import { useState, useEffect } from 'react';
import { ref, get, push, set, update } from 'firebase/database';
import { db } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { emailToKey, formatMoney, formatDateFromTs } from '../firebase/utils';
import { COUNTRIES } from '../data/countries';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import styles from './Wallet.module.css';

/** User minimum withdrawal amount (USD). Admin panel bhi isi limit ko follow karta hai. */
const MIN_WITHDRAW_USD = 10;
const METHOD_FEES = { PayPal: 0.07, Binance: 0.08 };
const METHODS_BY_COUNTRY = { IN: ['UPI', 'Bank'], other: ['PayPal', 'Binance'] };

function Wallet() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  
  // Wallet state
  const [walletState, setWalletState] = useState({
    currentBalance: 0,
    pendingBalance: 0,
    totalWithdrawn: 0
  });
  
  const [history, setHistory] = useState([]);
  const [paymentDetails, setPaymentDetails] = useState({});
  
  // Form state
  const [amount, setAmount] = useState('0.00');
  const [method, setMethod] = useState('UPI');
  const [account, setAccount] = useState('');
  // Bank details state
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [amountError, setAmountError] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [withdrawNote, setWithdrawNote] = useState(
    'Request ke baad amount Available se Pending me chala jata hai. Admin approve → Paid.',
  );
  const [walletError, setWalletError] = useState('');

  const mapStatusClass = (status) => {
    const s = (status || "").toLowerCase();
    if (s === "paid" || s === "completed") return `${styles.statusBadge} ${styles.statusPaid}`;
    if (s === "rejected" || s === "cancelled") return `${styles.statusBadge} ${styles.statusRejected}`;
    return `${styles.statusBadge} ${styles.statusPending}`;
  };

  const mapStatusLabel = (status) => {
    const s = (status || "").toLowerCase();
    if (s === "paid" || s === "completed") return "Paid";
    if (s === "rejected" || s === "cancelled") return "Rejected";
    return "Pending";
  };

  const loadWallet = async (emailKey) => {
    const walletRef = ref(db, "users/" + emailKey + "/wallet");
    const snap = await get(walletRef);

    if (!snap.exists()) {
      setWalletState({
        currentBalance: 0,
        pendingBalance: 0,
        totalWithdrawn: 0
      });
      setHistory([]);
      return;
    }

    const data = snap.val() || {};
    const current = Number(data.currentBalance || 0);
    
    setWalletState({
      currentBalance: current,
      pendingBalance: Number(data.pendingBalance || 0),
      totalWithdrawn: Number(data.totalWithdrawn || 0)
    });

    // Process history
    const rawReq = data.withdrawalRequests;
    let list = [];

    if (rawReq) {
      if (Array.isArray(rawReq)) {
        list = rawReq.filter(Boolean);
      } else if (typeof rawReq === "object") {
        list = Object.values(rawReq);
      }
    }

    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    setHistory(list);

    const savedPd = data.paymentDetails;
    if (savedPd && typeof savedPd === 'object') {
      setPaymentDetails(savedPd);
    }
  };

  const [payoutCountry, setPayoutCountry] = useState('IN');
  const [detailsNote, setDetailsNote] = useState('');

  useEffect(() => {
    if (!Object.keys(paymentDetails).length) return;
    const saved = paymentDetails;
    setPayoutCountry(saved.country || 'IN');
    setMethod(saved.method || 'UPI');
    setAccount(saved.account || '');
    setBankName(saved.bankName || '');
    setAccountNumber(saved.accountNumber || '');
    setIfscCode(saved.ifscCode || '');
    setAccountHolderName(saved.accountHolderName || '');
    setDetailsNote('Purani payout details pre-filled hain — naya address chahiye to fields edit karo, bas request submit karo.');
  }, [paymentDetails]);

  const countryMethods = payoutCountry === 'IN' ? METHODS_BY_COUNTRY.IN : METHODS_BY_COUNTRY.other;
  const activeMethod = countryMethods.includes(method) ? method : countryMethods[0];

  useEffect(() => {
    if (!user?.email) return;
    const emailKey = emailToKey(user.email);
    setWalletError('');
    loadWallet(emailKey)
      .then(() => setLoading(false))
      .catch((err) => {
        console.error('Wallet load error:', err);
        setWalletError('Wallet load nahi hui — thodi der baad dobara try karo.');
        setWalletState({ currentBalance: 0, pendingBalance: 0, totalWithdrawn: 0 });
        setHistory([]);
        setLoading(false);
      });
  }, [user]);

  // Update amount input when wallet state changes (EXACT same as HTML)
  useEffect(() => {
    if (walletState.currentBalance > 0) {
      setAmount(formatMoney(walletState.currentBalance));
    } else {
      setAmount('0.00');
    }
  }, [walletState.currentBalance]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAmountError('');
    setFormError('');
    setFormSuccess('');

    const amountVal = parseFloat(amount || "0");
    const useMethod = countryMethods.includes(method) ? method : countryMethods[0];

    if (isNaN(amountVal) || amountVal <= 0) {
      setAmountError("Sahi amount daalo.");
      return;
    }
    if (amountVal < MIN_WITHDRAW_USD) {
      setAmountError("Minimum withdraw amount $" + formatMoney(MIN_WITHDRAW_USD) + " hai.");
      return;
    }
    if (amountVal > walletState.currentBalance) {
      setAmountError("Itna balance available nahi hai. Max: $" + formatMoney(walletState.currentBalance));
      return;
    }
    if (useMethod === 'Bank') {
      if (!bankName.trim()) {
        setFormError("Bank name required hai.");
        return;
      }
      if (!accountNumber.trim()) {
        setFormError("Account number required hai.");
        return;
      }
      if (!ifscCode.trim()) {
        setFormError("IFSC code required hai.");
        return;
      }
      if (!accountHolderName.trim()) {
        setFormError("Account holder name required hai.");
        return;
      }
    } else if (useMethod === 'UPI' || useMethod === 'PayPal' || useMethod === 'Binance') {
      if (!account.trim()) {
        setFormError(
          useMethod === 'UPI' ? 'UPI ID required hai.'
          : useMethod === 'PayPal' ? 'PayPal email required hai.'
          : 'Binance UID / wallet address required hai.',
        );
        return;
      }
    }

    setSubmitting(true);

    try {
      const emailKey = emailToKey(user.email);

      let requestAmount = amountVal;
      let deductedAmount = amountVal;
      let fee = 0;

      const feeRate = METHOD_FEES[useMethod] || 0;
      if (feeRate > 0) {
        fee = Math.round(amountVal * feeRate * 100) / 100;
        requestAmount = Math.round((amountVal - fee) * 100) / 100;
      }

      const newCurrent = walletState.currentBalance - deductedAmount;
      const newPending = walletState.pendingBalance + requestAmount;

      const reqRef = ref(db, "users/" + emailKey + "/wallet/withdrawalRequests");
      const newRef = push(reqRef);

      const item = {
        id: newRef.key,
        createdAt: Date.now(),
        currency: "USD",
        status: "pending",
        amount: requestAmount,
        originalAmount: deductedAmount,
        feeAmount: fee,
        feePercent: feeRate * 100,
        method: useMethod,
        country: payoutCountry,
        account: useMethod === 'Bank' ? `${accountHolderName.trim()} - ${bankName.trim()}` : account.trim(),
        ...(useMethod === 'Bank' && {
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim(),
          accountHolderName: accountHolderName.trim()
        })
      };

      await set(newRef, item);

      const walletRef = ref(db, "users/" + emailKey + "/wallet");
      await update(walletRef, {
        currentBalance: newCurrent,
        pendingBalance: newPending,
        paymentDetails: {
          country: payoutCountry,
          method: useMethod,
          account: account.trim(),
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim(),
          accountHolderName: accountHolderName.trim(),
          updatedAt: Date.now()
        }
      });

      await loadWallet(emailKey);

      setWithdrawNote("Request submit ho gayi. Admin approve karega to status Pending → Paid ho jayega.");

      const accountDisplay = useMethod === 'Bank'
        ? `${accountHolderName.trim()} - ${bankName.trim()}`
        : account.trim();
      setFormSuccess(
        `Submitted · deducted $${formatMoney(deductedAmount)}` +
          (feeRate > 0 ? ` · pending me jayega $${formatMoney(requestAmount)}` : '') +
          ` · ${useMethod} · ${accountDisplay}`,
      );

      setAmount(walletState.currentBalance > 0 ? formatMoney(walletState.currentBalance) : '0.00');
      if (useMethod === 'Bank') {
        setBankName('');
        setAccountNumber('');
        setIfscCode('');
        setAccountHolderName('');
      } else {
        setAccount('');
      }
      
    } catch (err) {
      console.error(err);
      setFormError("Withdraw request save nahi hui — thodi der baad dobara try karo.");
    }

    setSubmitting(false);
  };

  if (loading) {
    return <LoadingSpinner message="Loading wallet..." />;
  }

  return (
    <Layout activeNav="wallet">
      <div className={styles.mainInner}>
        {/* Title */}
        <div className={styles.pageTitle}>
          <div>
            <h1>Wallet</h1>
            <p>Balance, pending, aur payouts — India me UPI/Bank, baaki countries me PayPal/Binance.</p>
          </div>
          <div className={styles.tagSmall}>
            <span className={styles.tagDot}></span>
            <span>Currency: USD ($)</span>
          </div>
        </div>

        {walletError && <div className={styles.errorText} style={{ display: 'block', marginBottom: '1rem' }}>{walletError}</div>}

        {/* WALLET SUMMARY */}
        <section className={styles.walletGrid}>
          {/* Current Balance */}
          <div className={`${styles.card} ${styles.highlightCard}`}>
            <div className={styles.highlightBg}></div>
            <div className={styles.highlightInner}>
              <div className={styles.statLabel}>
                <span>Current Balance</span>
                <span className={`${styles.badgeSoft} ${styles.badgeGreen}`}>Available</span>
              </div>
              <div className={styles.statValue}>$ {formatMoney(walletState.currentBalance)}</div>
              <div className={styles.statSub}>Itna amount abhi withdraw ke liye ready hai.</div>
              <div className={styles.hint}>Minimum payout: <b>$ {formatMoney(MIN_WITHDRAW_USD)}</b></div>
            </div>
          </div>

          {/* Pending Clearance */}
          <div className={styles.card}>
            <div className={styles.statLabel}>
              <span>Pending Clearance</span>
              <span className={`${styles.badgeSoft} ${styles.badgeYellow}`}>On Hold</span>
            </div>
            <div className={styles.statValue}>$ {formatMoney(walletState.pendingBalance)}</div>
            <div className={styles.statSub}>Recent earning jo abhi hold period me hai (e.g. 7 days).</div>
          </div>

          {/* Total Withdrawn */}
          <div className={styles.card}>
            <div className={styles.statLabel}>
              <span>Total Withdrawn</span>
              <span className={styles.badgeSoft}>Lifetime</span>
            </div>
            <div className={styles.statValue}>$ {formatMoney(walletState.totalWithdrawn)}</div>
            <div className={styles.statSub}>Ab tak tumhare account me bheja gaya total amount.</div>
          </div>
        </section>

        {/* WITHDRAW + HISTORY */}
        <section className={styles.bottomGrid}>
          {/* Withdraw Request */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Withdraw Request</h2>
                <span>Current balance se payout request bhejo.</span>
              </div>
              <span className={styles.badgeSoft}>
                Min: ${formatMoney(MIN_WITHDRAW_USD)} · Max: ${formatMoney(walletState.currentBalance)}
              </span>
            </div>

            <form onSubmit={handleSubmit}>
              <div className={styles.field}>
                <label htmlFor="amount">Amount ($)</label>
                <input
                  id="amount"
                  type="number"
                  step="0.01"
                  min={MIN_WITHDRAW_USD}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  max={walletState.currentBalance}
                  required
                />
                <span className={styles.hintText}>Minimum: ${formatMoney(MIN_WITHDRAW_USD)} – agar isse kam doge to request reject ho sakti hai.</span>
                {amountError && <span className={styles.errorText} style={{ display: 'block' }}>{amountError}</span>}
              </div>

              <div className={styles.field}>
                <label htmlFor="payoutCountry">Payout Country</label>
                <select
                  id="payoutCountry"
                  value={payoutCountry}
                  onChange={(e) => {
                    setPayoutCountry(e.target.value);
                    setMethod(e.target.value === 'IN' ? 'UPI' : 'PayPal');
                    setFormError('');
                  }}
                  required
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <span className={styles.hintText}>
                  {payoutCountry === 'IN'
                    ? 'India me UPI ya Bank Transfer se payment milti hai.'
                    : 'Baaki countries me PayPal ya Binance USDT se payment milti hai.'}
                </span>
              </div>

              <div className={styles.field}>
                <label htmlFor="method">Payment Method</label>
                <select
                  id="method"
                  value={activeMethod}
                  onChange={(e) => setMethod(e.target.value)}
                  required
                >
                  {countryMethods.map((m) => {
                    const label =
                      m === 'UPI' ? 'UPI' :
                      m === 'Bank' ? 'Bank Transfer' :
                      m === 'PayPal' ? 'PayPal' :
                      'Binance USDT (TRC20)';
                    return <option key={m} value={m}>{label}</option>;
                  })}
                </select>
                <span className={styles.hintText}>
                  {countryMethods.includes('UPI')
                    ? 'UPI aur Bank Transfer par <b>koi charge nahi</b> — poora amount milega.'
                    : 'Charge: <b>PayPal par 7%</b> · <b>Binance par 8%</b> — baaki hi amount pending me jayega.'}
                </span>
              </div>

              {detailsNote && <p className={styles.withdrawNote}>{detailsNote}</p>}

              {activeMethod === 'Bank' ? (
                <>
                  <div className={styles.field}>
                    <label htmlFor="bankName">Bank Name</label>
                    <input
                      id="bankName"
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g., State Bank of India, HDFC Bank"
                      required
                    />
                    <span className={styles.hintText}>Apne bank ka naam likho.</span>
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="accountHolderName">Account Holder Name</label>
                    <input
                      id="accountHolderName"
                      type="text"
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      placeholder="Account holder ka naam (exactly bank me jaisa hai)"
                      required
                    />
                    <span className={styles.hintText}>Account holder ka naam jo bank me registered hai.</span>
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="accountNumber">Account Number</label>
                    <input
                      id="accountNumber"
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="Bank account number"
                      required
                    />
                    <span className={styles.hintText}>Apna bank account number likho.</span>
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="ifscCode">IFSC Code</label>
                    <input
                      id="ifscCode"
                      type="text"
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      placeholder="e.g., SBIN0001234"
                      required
                      maxLength={11}
                      style={{ textTransform: 'uppercase' }}
                    />
                    <span className={styles.hintText}>Bank ka IFSC code (11 characters).</span>
                  </div>
                </>
              ) : (
                <div className={styles.field}>
                  <label htmlFor="account">
                    {activeMethod === 'UPI' ? 'UPI ID'
                      : activeMethod === 'PayPal' ? 'PayPal Email'
                      : 'Binance UID / Wallet Address'}
                  </label>
                  <input
                    id="account"
                    type="text"
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    placeholder={activeMethod === 'UPI' ? 'example@upi'
                      : activeMethod === 'PayPal' ? 'your-email@gmail.com'
                      : 'Binance UID / TRC20 address'}
                    required
                  />
                  <span className={styles.hintText}>
                    {activeMethod === 'UPI'
                      ? 'Apna UPI ID likho (e.g., yourname@paytm, yourname@ybl).'
                      : activeMethod === 'PayPal'
                        ? 'Apna PayPal account wali email likho — wahi par payment jayega.'
                        : 'Binance UID ya USDT TRC20 wallet address likho.'}
                  </span>
                </div>
              )}

              <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                <span>{submitting ? 'Submitting…' : 'Submit Withdraw Request'}</span>
              </button>
            </form>

            {formError ? <p className={styles.formBannerErr}>{formError}</p> : null}
            {formSuccess ? <p className={styles.formBannerOk}>{formSuccess}</p> : null}
            <p className={styles.withdrawNote}>{withdrawNote}</p>
          </div>

          {/* Payout History */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Payout History</h2>
                <span>Recent withdraw requests · live status.</span>
              </div>
            </div>

            <div className={styles.tableWrapper}>
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Amount ($)</th>
                    <th>Method</th>
                    <th>Account / Details</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan="5" className={styles.emptyCell}>
                        <div className={styles.guidedEmpty}>
                          <p className={styles.guidedTitle}>No withdraw requests yet</p>
                          <p className={styles.guidedText}>
                            Minimum payout <strong>${formatMoney(MIN_WITHDRAW_USD)}</strong>. Left
                            form se request bhejo — yahan status dikhega.
                          </p>
                          <div className={styles.statusLegend}>
                            <span>
                              <i className={styles.dotPending} /> Pending — review
                            </span>
                            <span>
                              <i className={styles.dotPaid} /> Paid — sent
                            </span>
                            <span>
                              <i className={styles.dotRejected} /> Rejected — returned
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    history.map((item) => (
                      <tr key={item.id || item.createdAt}>
                        <td>{formatDateFromTs(item.createdAt || Date.now())}</td>
                        <td>$ {formatMoney(item.amount)}</td>
                        <td>{item.method || "-"}</td>
                        <td>
                          <span style={{ fontSize: '0.72rem', color: '#9ca3af' }}>
                            {item.method === 'Bank' && item.bankName 
                              ? `${item.accountHolderName || ''} - ${item.bankName || ''} (${item.accountNumber ? item.accountNumber.substring(0, 4) + '****' : ''})`
                              : (item.account || "-")
                            }
                          </span>
                          {item.method === 'Bank' && item.ifscCode && (
                            <span style={{ fontSize: '0.7rem', color: '#6b7280', display: 'block', marginTop: '0.2rem' }}>
                              IFSC: {item.ifscCode}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={mapStatusClass(item.status)}>
                            <span className={styles.statusDot}></span> {mapStatusLabel(item.status)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <p className={styles.note}>
              {history.length > 0 
                ? `Latest ${history.length} withdraw requests.`
                : 'Status: Pending → Paid / Rejected.'}
            </p>
          </div>
        </section>
      </div>
    </Layout>
  );
}

export default Wallet;
