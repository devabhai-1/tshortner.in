import {
  verifyUser,
  identityPost,
  parseCookies,
  unsealData,
  setSessionCookie,
  rtdbGet,
  rtdbSet,
  handlePreflight,
  readAnyBody,
  sendJson,
} from './_lib/fb.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res, 'GET, PUT, OPTIONS')) return;

  try {
    const user = await verifyUser(req, res);
    const profilePath = `users/${user.emailKey}/profile`;

    if (req.method === 'GET') {
      let profile = await rtdbGet(profilePath, user.idToken);
      if (!profile) {
        const now = Date.now();
        profile = {
          name: user.name || user.email,
          email: user.email,
          country: 'IN',
          uid: user.uid,
          createdAt: now,
          lastLogin: now,
        };
        await rtdbSet(profilePath, profile, user.idToken);
      }
      return sendJson(res, 200, { ok: true, profile });
    }

    if (req.method === 'PUT') {
      const body = await readAnyBody(req);
      const nameVal = String(body.name || '').trim();
      if (!nameVal) {
        return sendJson(res, 400, { ok: false, error: 'Name empty nahi ho sakta.' });
      }
      const country = String(body.country || 'IN').trim().toUpperCase().slice(0, 8);
      const old = (await rtdbGet(profilePath, user.idToken)) || {};
      const payload = {
        ...old,
        name: nameVal,
        country,
        email: old.email || user.email,
        uid: old.uid || user.uid,
        lastLogin: Date.now(),
      };
      await rtdbSet(profilePath, payload, user.idToken);

      // Update Firebase Auth displayName & refresh cookie name server-side
      await identityPost('accounts:update', {
        idToken: user.idToken,
        displayName: nameVal,
      }).catch(() => {});

      const cookies = parseCookies(req);
      const curSess = cookies.ts_session ? unsealData(cookies.ts_session) : null;
      if (curSess) {
        setSessionCookie(req, res, { ...curSess, name: nameVal });
      }

      return sendJson(res, 200, { ok: true, profile: payload });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Server error' });
  }
}
