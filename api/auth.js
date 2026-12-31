import crypto from 'node:crypto';
import {
  verifyUser,
  verifyIdTokenString,
  identityPost,
  rtdbGet,
  createUserNodeOnServer,
  ensureUserNodeOnServer,
  attachReferralOnServer,
  sealData,
  unsealData,
  setSessionCookie,
  clearSessionCookie,
  handlePreflight,
  readAnyBody,
  sendJson,
} from './_lib/fb.js';

function getQueryParam(req, name) {
  if (req.query && req.query[name] !== undefined) return String(req.query[name]);
  try {
    const u = new URL(req.url, 'http://localhost');
    return u.searchParams.get(name) || '';
  } catch {
    return '';
  }
}

function getRequestOrigin(req) {
  const proto = String(req.headers?.['x-forwarded-proto'] || 'http')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto === 'https' ? 'https' : 'http'}://${host}`;
}

function mapIdentityError(fbMsg) {
  const m = String(fbMsg || '').toUpperCase();
  if (m === 'EMAIL_NOT_FOUND') return { code: 'auth/user-not-found', message: 'Ye email registered nahi hai.' };
  if (m === 'INVALID_PASSWORD' || m === 'INVALID_LOGIN_CREDENTIALS') {
    return { code: 'auth/wrong-password', message: 'Galat email ya password.' };
  }
  if (m === 'TOO_MANY_ATTEMPTS_TRY_LATER') {
    return { code: 'auth/too-many-requests', message: 'Too many attempts, thodi der baad try karo.' };
  }
  if (m === 'EMAIL_EXISTS') return { code: 'auth/email-already-in-use', message: 'Ye email pehle se use ho rahi hai.' };
  if (m === 'WEAK_PASSWORD') {
    return { code: 'auth/weak-password', message: 'Password kam se kam 6 characters ka hona chahiye.' };
  }
  if (m === 'INVALID_EMAIL') return { code: 'auth/invalid-email', message: 'Invalid email format.' };
  if (m === 'USER_DISABLED') return { code: 'auth/user-disabled', message: 'Account disabled hai.' };
  return { code: 'auth/error', message: 'Authentication fail ho gaya. Dobara try karo.' };
}

function sanitizeNextPath(raw) {
  const s = String(raw || '').trim();
  if (!s || !s.startsWith('/') || s.startsWith('//') || s.startsWith('/api/')) {
    return '/dashboard';
  }
  return s;
}

function renderOAuthRedirectHtml(result, returnTo = '/dashboard') {
  const safePayload = JSON.stringify({ type: 'ts_auth_done', ...result });
  const redirectPath = result.ok
    ? sanitizeNextPath(returnTo)
    : `/login?auth_error=${encodeURIComponent(result.error || 'Google login failed.')}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Signing in...</title>
  <style>
    body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1120;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;text-align:center}
  </style>
</head>
<body>
  <div>Completing sign-in...</div>
  <script>
    (function(){
      var payload = ${safePayload};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          window.close();
          setTimeout(function(){ window.close(); }, 300);
          return;
        }
      } catch (e) {}
      window.location.replace(${JSON.stringify(redirectPath)});
    })();
  </script>
</body>
</html>`;
}

export default async function handler(req, res) {
  if (handlePreflight(req, res, 'GET, POST, OPTIONS')) return;

  try {
    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action');

      if (action === 'googleStart') {
        const origin = getRequestOrigin(req);
        const callbackUri = `${origin}/api/auth`;
        const refCode = String(getQueryParam(req, 'ref') || '').trim().toUpperCase().slice(0, 32);
        const returnTo = sanitizeNextPath(getQueryParam(req, 'next') || '/dashboard');

        let clientId = String(process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
        if (!clientId) {
          const uriData = await identityPost('accounts:createAuthUri', {
            providerId: 'google.com',
            continueUri: callbackUri,
          });
          const parsed = new URL(uriData.authUri);
          clientId = parsed.searchParams.get('client_id') || '';
        }
        if (!clientId) {
          return sendJson(res, 500, { ok: false, error: 'Google login not configured' });
        }

        const nonce = crypto.randomBytes(16).toString('hex');
        // Seal OAuth state directly into Google's `state` parameter (immune to cross-site SameSite cookie blocks)
        const sealedState = sealData({
          nonce,
          refCode,
          callbackUri,
          returnTo,
          ts: Date.now(),
        });

        const oauthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        oauthUrl.searchParams.set('client_id', clientId);
        oauthUrl.searchParams.set('redirect_uri', callbackUri);
        oauthUrl.searchParams.set('response_type', 'id_token');
        oauthUrl.searchParams.set('response_mode', 'form_post');
        oauthUrl.searchParams.set('scope', 'openid email profile');
        oauthUrl.searchParams.set('nonce', nonce);
        oauthUrl.searchParams.set('state', sealedState);
        oauthUrl.searchParams.set('prompt', 'select_account');

        res.statusCode = 302;
        res.setHeader('Location', oauthUrl.toString());
        res.end();
        return;
      }

      // Session inspection (returns authenticated: false with 200 if not logged in — clean for App startup!)
      try {
        const user = await verifyUser(req, res);
        const [banVal, profile] = await Promise.all([
          rtdbGet(`xRouteConfig/banned/${user.emailKey}`, user.idToken).catch(() => null),
          rtdbGet(`users/${user.emailKey}/profile`, user.idToken).catch(() => null),
        ]);
        const banInfo = banVal && banVal.banned !== false ? banVal : null;
        const fallbackName = user.name || user.email.split('@')[0];
        const userName = (profile && profile.name) || fallbackName;
        return sendJson(res, 200, {
          ok: true,
          authenticated: true,
          user: {
            uid: user.uid,
            email: user.email,
            displayName: userName,
          },
          banInfo,
          userName,
        });
      } catch {
        return sendJson(res, 200, {
          ok: true,
          authenticated: false,
          user: null,
          banInfo: null,
          userName: '',
        });
      }
    }

    if (req.method === 'POST') {
      const body = await readAnyBody(req);

      // Google OAuth form_post callback
      if (body.id_token || body.error) {
        const oauthState = unsealData(String(body.state || ''));
        const isFresh =
          oauthState &&
          oauthState.nonce &&
          oauthState.ts &&
          Date.now() - Number(oauthState.ts) < 15 * 60 * 1000;
        const returnTo = sanitizeNextPath(oauthState?.returnTo || '/dashboard');

        if (body.error) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end(renderOAuthRedirectHtml({ ok: false, error: 'Google login cancelled.' }, returnTo));
        }
        if (!isFresh) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end(renderOAuthRedirectHtml({ ok: false, error: 'Login session expired. Dobara try karein.' }, returnTo));
        }

        try {
          const idpRes = await identityPost('accounts:signInWithIdp', {
            postBody: `id_token=${encodeURIComponent(String(body.id_token))}&providerId=google.com`,
            requestUri: oauthState.callbackUri || `${getRequestOrigin(req)}/api/auth`,
            returnSecureToken: true,
            returnIdpCredential: true,
          });
          const verified = await verifyIdTokenString(idpRes.idToken);
          const sessionUser = {
            ...verified,
            name: idpRes.displayName || verified.name || verified.email.split('@')[0],
          };
          setSessionCookie(req, res, {
            idToken: idpRes.idToken,
            refreshToken: idpRes.refreshToken || '',
            exp: verified.exp,
            uid: sessionUser.uid,
            email: sessionUser.email,
            name: sessionUser.name,
          });

          const ensured = await ensureUserNodeOnServer(sessionUser, sessionUser.name);
          if (oauthState.refCode && ensured.mode === 'new') {
            await attachReferralOnServer(sessionUser, oauthState.refCode).catch(() => {});
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end(
            renderOAuthRedirectHtml(
              {
                ok: true,
                mode: ensured.mode,
                user: {
                  uid: sessionUser.uid,
                  email: sessionUser.email,
                  displayName: sessionUser.name,
                },
              },
              returnTo,
            ),
          );
        } catch (err) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end(
            renderOAuthRedirectHtml({ ok: false, error: err.message || 'Google sign-in failed.' }, returnTo),
          );
        }
      }

      const action = String(body.action || '').trim();

      if (action === 'logout') {
        clearSessionCookie(req, res);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'login') {
        const email = String(body.email || '').trim();
        const password = String(body.password || '');
        if (!email || !password) {
          return sendJson(res, 400, {
            ok: false,
            code: 'auth/invalid-input',
            error: 'Email aur password required hai.',
          });
        }
        try {
          const authRes = await identityPost('accounts:signInWithPassword', {
            email,
            password,
            returnSecureToken: true,
          });
          const verified = await verifyIdTokenString(authRes.idToken);
          const sessionUser = {
            ...verified,
            name: authRes.displayName || verified.name || verified.email.split('@')[0],
          };
          setSessionCookie(req, res, {
            idToken: authRes.idToken,
            refreshToken: authRes.refreshToken || '',
            exp: verified.exp,
            uid: sessionUser.uid,
            email: sessionUser.email,
            name: sessionUser.name,
          });

          await ensureUserNodeOnServer(sessionUser, sessionUser.name);
          const [banVal, profile] = await Promise.all([
            rtdbGet(`xRouteConfig/banned/${sessionUser.emailKey}`, sessionUser.idToken).catch(() => null),
            rtdbGet(`users/${sessionUser.emailKey}/profile`, sessionUser.idToken).catch(() => null),
          ]);
          const displayName = (profile && profile.name) || sessionUser.name;
          return sendJson(res, 200, {
            ok: true,
            user: { uid: sessionUser.uid, email: sessionUser.email, displayName },
            banInfo: banVal && banVal.banned !== false ? banVal : null,
            userName: displayName,
          });
        } catch (err) {
          const mapped = mapIdentityError(err.fbMessage);
          return sendJson(res, 401, { ok: false, code: mapped.code, error: mapped.message });
        }
      }

      if (action === 'signup') {
        const email = String(body.email || '').trim();
        const password = String(body.password || '');
        const name = String(body.name || '').trim();
        const refCode = String(body.refCode || '').trim().toUpperCase();
        if (!email || !password) {
          return sendJson(res, 400, {
            ok: false,
            code: 'auth/invalid-input',
            error: 'Email aur password required hai.',
          });
        }
        try {
          const authRes = await identityPost('accounts:signUp', {
            email,
            password,
            returnSecureToken: true,
          });
          let idToken = authRes.idToken;
          if (name) {
            const updRes = await identityPost('accounts:update', {
              idToken,
              displayName: name,
              returnSecureToken: true,
            }).catch(() => null);
            if (updRes && updRes.idToken) idToken = updRes.idToken;
          }
          const verified = await verifyIdTokenString(idToken);
          const displayName = name || verified.email.split('@')[0];
          const sessionUser = { ...verified, name: displayName };

          setSessionCookie(req, res, {
            idToken,
            refreshToken: authRes.refreshToken || '',
            exp: verified.exp,
            uid: sessionUser.uid,
            email: sessionUser.email,
            name: displayName,
          });

          await createUserNodeOnServer(sessionUser, displayName);
          if (refCode) {
            await attachReferralOnServer(sessionUser, refCode).catch(() => {});
          }

          return sendJson(res, 200, {
            ok: true,
            user: { uid: sessionUser.uid, email: sessionUser.email, displayName },
            banInfo: null,
            userName: displayName,
          });
        } catch (err) {
          const mapped = mapIdentityError(err.fbMessage);
          return sendJson(res, 400, { ok: false, code: mapped.code, error: mapped.message });
        }
      }

      // Authenticated session helpers (legacy/fallback)
      const user = await verifyUser(req, res);

      if (action === 'create') {
        await createUserNodeOnServer(user, String(body.name || '').trim());
        return sendJson(res, 200, { ok: true, mode: 'new' });
      }

      if (action === 'ensure') {
        const result = await ensureUserNodeOnServer(user, String(body.name || '').trim());
        return sendJson(res, 200, { ok: true, mode: result.mode });
      }

      if (action === 'attachReferral') {
        const attached = await attachReferralOnServer(user, body.refCode);
        return sendJson(res, 200, { ok: true, attached });
      }

      return sendJson(res, 400, { ok: false, error: 'Unsupported action' });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Server error' });
  }
}
