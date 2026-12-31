import {
  verifyUser,
  rtdbGet,
  rtdbSet,
  rtdbPatch,
  generateReferralCode,
  handlePreflight,
  sendJson,
} from './_lib/fb.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res, 'GET, OPTIONS')) return;

  try {
    if (req.method !== 'GET') {
      return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    }

    const user = await verifyUser(req, res);
    let code = await rtdbGet(`users/${user.emailKey}/referral/code`, user.idToken);

    if (!code) {
      code = generateReferralCode(user.email, 0);
      await Promise.all([
        rtdbSet(`users/${user.emailKey}/referral/code`, code, user.idToken),
        rtdbPatch(
          `referrals/${code}`,
          { code, email: user.email, createdAt: Date.now() },
          user.idToken,
        ),
      ]);
    }

    const refData = await rtdbGet(`referrals/${code}`, user.idToken).catch(() => null);
    const usersObj = (refData && refData.users) || {};
    const entries = Object.entries(usersObj).map(([ek, v]) => ({
      ek,
      email: (v && v.email) || ek.replace(/,/g, '.'),
      createdAt: (v && v.createdAt) || null,
    }));

    const earnings = await Promise.all(
      entries.map((e) =>
        rtdbGet(`users/${e.ek}/dashboard/totalEarning`, user.idToken).catch(() => 0),
      ),
    );

    const referrals = entries.map((e, i) => ({
      email: e.email,
      createdAt: e.createdAt,
      totalEarning: Number(earnings[i]) || 0,
    }));

    return sendJson(res, 200, { ok: true, code, referrals });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Server error' });
  }
}
