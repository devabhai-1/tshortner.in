import {
  verifyUser,
  rtdbGet,
  rtdbPatch,
  rtdbPush,
  handlePreflight,
  readJsonBody,
  sendJson,
} from './_lib/fb.js';

const MIN_WITHDRAW_USD = 10;
const METHOD_FEES = { PayPal: 0.07, Binance: 0.08 };
const METHODS_BY_COUNTRY = { IN: ['UPI', 'Bank'], other: ['PayPal', 'Binance'] };

function formatWalletPayload(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const rawReq = data.withdrawalRequests;
  let list = [];
  if (rawReq) {
    list = Array.isArray(rawReq)
      ? rawReq.filter(Boolean)
      : typeof rawReq === 'object'
        ? Object.values(rawReq).filter(Boolean)
        : [];
  }
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return {
    walletState: {
      currentBalance: Number(data.currentBalance || 0),
      pendingBalance: Number(data.pendingBalance || 0),
      totalWithdrawn: Number(data.totalWithdrawn || 0),
    },
    history: list,
    paymentDetails: data.paymentDetails && typeof data.paymentDetails === 'object' ? data.paymentDetails : {},
  };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res, 'GET, POST, OPTIONS')) return;

  try {
    const user = await verifyUser(req, res);
    const walletPath = `users/${user.emailKey}/wallet`;

    if (req.method === 'GET') {
      const data = await rtdbGet(walletPath, user.idToken);
      return sendJson(res, 200, { ok: true, ...formatWalletPayload(data) });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const payoutCountry = String(body.country || 'IN').trim().toUpperCase();
      const countryMethods = payoutCountry === 'IN' ? METHODS_BY_COUNTRY.IN : METHODS_BY_COUNTRY.other;
      const useMethod = countryMethods.includes(body.method) ? body.method : countryMethods[0];
      const amountVal = parseFloat(body.amount || '0');

      const account = String(body.account || '').trim();
      const bankName = String(body.bankName || '').trim();
      const accountNumber = String(body.accountNumber || '').trim();
      const ifscCode = String(body.ifscCode || '').trim();
      const accountHolderName = String(body.accountHolderName || '').trim();

      if (isNaN(amountVal) || amountVal <= 0) {
        return sendJson(res, 400, { ok: false, field: 'amount', error: 'Sahi amount daalo.' });
      }
      if (amountVal < MIN_WITHDRAW_USD) {
        return sendJson(res, 400, {
          ok: false,
          field: 'amount',
          error: `Minimum withdraw amount $${MIN_WITHDRAW_USD.toFixed(2)} hai.`,
        });
      }

      if (useMethod === 'Bank') {
        if (!bankName) return sendJson(res, 400, { ok: false, error: 'Bank name required hai.' });
        if (!accountNumber) return sendJson(res, 400, { ok: false, error: 'Account number required hai.' });
        if (!ifscCode) return sendJson(res, 400, { ok: false, error: 'IFSC code required hai.' });
        if (!accountHolderName) {
          return sendJson(res, 400, { ok: false, error: 'Account holder name required hai.' });
        }
      } else if (!account) {
        const msg =
          useMethod === 'UPI'
            ? 'UPI ID required hai.'
            : useMethod === 'PayPal'
              ? 'PayPal email required hai.'
              : 'Binance UID / wallet address required hai.';
        return sendJson(res, 400, { ok: false, error: msg });
      }

      const currentWallet = (await rtdbGet(walletPath, user.idToken)) || {};
      const currentBalance = Number(currentWallet.currentBalance || 0);
      const pendingBalance = Number(currentWallet.pendingBalance || 0);

      if (amountVal > currentBalance) {
        return sendJson(res, 400, {
          ok: false,
          field: 'amount',
          error: `Itna balance available nahi hai. Max: $${currentBalance.toFixed(2)}`,
        });
      }

      let requestAmount = amountVal;
      const deductedAmount = amountVal;
      let fee = 0;
      const feeRate = METHOD_FEES[useMethod] || 0;
      if (feeRate > 0) {
        fee = Math.round(amountVal * feeRate * 100) / 100;
        requestAmount = Math.round((amountVal - fee) * 100) / 100;
      }

      const newCurrent = Math.max(0, Math.round((currentBalance - deductedAmount) * 100) / 100);
      const newPending = Math.round((pendingBalance + requestAmount) * 100) / 100;

      const draftItem = {
        createdAt: Date.now(),
        currency: 'USD',
        status: 'pending',
        amount: requestAmount,
        originalAmount: deductedAmount,
        feeAmount: fee,
        feePercent: feeRate * 100,
        method: useMethod,
        country: payoutCountry,
        account: useMethod === 'Bank' ? `${accountHolderName} - ${bankName}` : account,
        ...(useMethod === 'Bank' && {
          bankName,
          accountNumber,
          ifscCode,
          accountHolderName,
        }),
      };

      const pushed = await rtdbPush(`${walletPath}/withdrawalRequests`, draftItem, user.idToken);
      const reqId = pushed && pushed.name ? pushed.name : `w_${Date.now()}`;
      await rtdbPatch(`${walletPath}/withdrawalRequests/${reqId}`, { id: reqId }, user.idToken);

      await rtdbPatch(
        walletPath,
        {
          currentBalance: newCurrent,
          pendingBalance: newPending,
          paymentDetails: {
            country: payoutCountry,
            method: useMethod,
            account,
            bankName,
            accountNumber,
            ifscCode,
            accountHolderName,
            updatedAt: Date.now(),
          },
        },
        user.idToken,
      );

      const refreshed = await rtdbGet(walletPath, user.idToken);
      return sendJson(res, 200, {
        ok: true,
        submitted: {
          deductedAmount,
          requestAmount,
          feeRate,
          method: useMethod,
          accountDisplay: draftItem.account,
        },
        ...formatWalletPayload(refreshed),
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Server error' });
  }
}
