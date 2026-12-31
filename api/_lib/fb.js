/**
 * Server-side Firebase Auth, Session Cookie & RTDB helper for tshortner.in /api/* routes.
 * ZERO Firebase keys, authDomain, projectId, appId, or databaseURL are ever exposed to client JS.
 */
import crypto from 'node:crypto';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const IDENTITY_BASE = 'https://identitytoolkit.googleapis.com/v1';
const SECURE_TOKEN_URL = 'https://securetoken.googleapis.com/v1/token';
const SESSION_COOKIE_NAME = 'ts_session';
const OAUTH_STATE_COOKIE_NAME = 'ts_oauth_state';

let certsCache = { certs: null, expiresAt: 0 };
let oauthCache = { token: '', expiresAt: 0 };

export function getDbBase() {
  const base = String(
    process.env.FIREBASE_DATABASE_URL || process.env.VITE_FIREBASE_DATABASE_URL || '',
  )
    .trim()
    .replace(/\/+$/, '');
  if (!base) {
    throw new Error('Server database configuration missing');
  }
  return base;
}

export function getProjectId() {
  return String(
    process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '',
  ).trim();
}

export function getApiKey() {
  const key = String(
    process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '',
  ).trim();
  if (!key) {
    throw new Error('Server auth configuration missing');
  }
  return key;
}

function getSessionKey() {
  const seed =
    String(process.env.SESSION_SECRET || '').trim() ||
    `${getApiKey()}|${getDbBase()}|${getProjectId()}|ts_session_v2`;
  return crypto.createHash('sha256').update(seed).digest();
}

export function sealData(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getSessionKey(), iv);
  const plain = Buffer.from(JSON.stringify(obj), 'utf8');
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64url');
}

export function unsealData(token) {
  try {
    const buf = Buffer.from(String(token || ''), 'base64url');
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getSessionKey(), iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return JSON.parse(dec.toString('utf8'));
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const out = {};
  const raw = String(req.headers?.cookie || '');
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isSecureRequest(req) {
  const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').toLowerCase();
  return host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1');
}

function appendSetCookie(res, cookieStr) {
  const prev = res.getHeader?.('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieStr]);
  }
}

export function setSessionCookie(req, res, sessionObj) {
  const sealed = sealData(sessionObj);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sealed)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=2592000',
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
}

export function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
}

export function setOAuthStateCookie(req, res, stateObj) {
  const sealed = sealData(stateObj);
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(sealed)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=600',
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
}

export function readAndClearOAuthStateCookie(req, res) {
  const cookies = parseCookies(req);
  const raw = cookies[OAUTH_STATE_COOKIE_NAME];
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
  return raw ? unsealData(raw) : null;
}

export function emailToKey(email) {
  return String(email || '').trim().replace(/\./g, ',');
}

export function buildDailyMap(days = 90) {
  const out = {};
  const t = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(t);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    out[key] = { impressions: 0, cpm: 0, earning: 0 };
  }
  return out;
}

export function generateReferralCode(email, index = 0) {
  const hash = (String(email || '') + index).split('').reduce((acc, ch) => {
    return (acc << 5) - acc + ch.charCodeAt(0);
  }, 0);
  return Math.abs(hash).toString(36).substring(0, 8).toUpperCase();
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(data));
}

export function handlePreflight(req, res, methods = 'GET, POST, PUT, PATCH, OPTIONS') {
  if (req.headers.origin) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export async function readAnyBody(req) {
  const ct = String(req.headers?.['content-type'] || '').toLowerCase();
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  let raw = '';
  if (typeof req.body === 'string') {
    raw = req.body;
  } else if (Buffer.isBuffer(req.body)) {
    raw = req.body.toString('utf8');
  } else {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (ct.includes('application/x-www-form-urlencoded') && !trimmed.startsWith('{')) {
    return Object.fromEntries(new URLSearchParams(trimmed));
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    if (trimmed.includes('=')) {
      return Object.fromEntries(new URLSearchParams(trimmed));
    }
    return {};
  }
}

export const readJsonBody = readAnyBody;

function decodeBase64UrlJson(seg) {
  const b64 = String(seg || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  return JSON.parse(Buffer.from(b64 + pad, 'base64').toString('utf8'));
}

async function fetchGoogleCerts() {
  const now = Date.now();
  if (certsCache.certs && now < certsCache.expiresAt) {
    return certsCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error('Auth key fetch failed');
  }
  const certs = await res.json();
  const cc = String(res.headers.get('cache-control') || '');
  const m = cc.match(/max-age=(\d+)/i);
  const ttlMs = m ? Number(m[1]) * 1000 : 3600 * 1000;
  certsCache = { certs, expiresAt: now + Math.min(ttlMs, 6 * 3600 * 1000) };
  return certs;
}

export async function verifyIdTokenString(idToken) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) {
    const err = new Error('Invalid token format');
    err.status = 401;
    throw err;
  }

  let header;
  let payload;
  try {
    header = decodeBase64UrlJson(parts[0]);
    payload = decodeBase64UrlJson(parts[1]);
  } catch {
    const err = new Error('Malformed token');
    err.status = 401;
    throw err;
  }

  if (header.alg !== 'RS256' || !header.kid) {
    const err = new Error('Unsupported token algorithm');
    err.status = 401;
    throw err;
  }

  const certs = await fetchGoogleCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    certsCache.expiresAt = 0;
    const fresh = await fetchGoogleCerts();
    certPem = fresh[header.kid];
  }
  if (!certPem) {
    const err = new Error('Token key not found');
    err.status = 401;
    throw err;
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(parts[0] + '.' + parts[1]);
  verifier.end();
  const sigB64 = parts[2].replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = sigB64.length % 4 === 0 ? '' : '='.repeat(4 - (sigB64.length % 4));
  const sigBuf = Buffer.from(sigPad ? sigB64 + sigPad : sigB64, 'base64');

  if (!verifier.verify(certPem, sigBuf)) {
    const err = new Error('Invalid token signature');
    err.status = 401;
    throw err;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const projectId = getProjectId();
  if (!payload.exp || payload.exp <= nowSec - 30) {
    const err = new Error('Token expired');
    err.status = 401;
    throw err;
  }
  if (projectId) {
    if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
      const err = new Error('Token audience mismatch');
      err.status = 401;
      throw err;
    }
  }

  const uid = String(payload.sub || payload.user_id || '').trim();
  const email = String(payload.email || '').trim();
  if (!uid || !email) {
    const err = new Error('Token missing user identity');
    err.status = 401;
    throw err;
  }

  return {
    uid,
    email,
    emailKey: emailToKey(email),
    name: String(payload.name || '').trim(),
    exp: Number(payload.exp) || 0,
    idToken,
  };
}

export async function refreshFirebaseSession(refreshToken) {
  const apiKey = getApiKey();
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: String(refreshToken || ''),
  });
  const res = await fetch(`${SECURE_TOKEN_URL}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id_token) {
    const err = new Error('Session expired — please login again');
    err.status = 401;
    throw err;
  }
  const verified = await verifyIdTokenString(data.id_token);
  return {
    ...verified,
    refreshToken: data.refresh_token || refreshToken,
  };
}

/**
 * Authenticates request via HttpOnly `ts_session` cookie (auto-refreshing expired tokens)
 * OR `Authorization: Bearer <idToken>`.
 */
export async function verifyUser(req, res) {
  const authHeader = String(req.headers?.authorization || '').trim();
  const m = authHeader.match(/^Bearer\s+(.+)$/i);
  if (m) {
    return verifyIdTokenString(m[1].trim());
  }

  const cookies = parseCookies(req);
  const sess = cookies[SESSION_COOKIE_NAME] ? unsealData(cookies[SESSION_COOKIE_NAME]) : null;
  if (!sess || !sess.idToken) {
    const err = new Error('Authentication required');
    err.status = 401;
    throw err;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (sess.exp && sess.exp > nowSec + 120) {
    try {
      const verified = await verifyIdTokenString(sess.idToken);
      return {
        ...verified,
        name: sess.name || verified.name,
        refreshToken: sess.refreshToken || '',
      };
    } catch {
      /* fall through to refresh */
    }
  }

  if (!sess.refreshToken) {
    if (res) clearSessionCookie(req, res);
    const err = new Error('Session expired');
    err.status = 401;
    throw err;
  }

  try {
    const refreshed = await refreshFirebaseSession(sess.refreshToken);
    const nextSession = {
      idToken: refreshed.idToken,
      refreshToken: refreshed.refreshToken,
      exp: refreshed.exp,
      uid: refreshed.uid,
      email: refreshed.email,
      name: sess.name || refreshed.name,
    };
    if (res) setSessionCookie(req, res, nextSession);
    return {
      ...refreshed,
      name: nextSession.name,
    };
  } catch (err) {
    if (res) clearSessionCookie(req, res);
    throw err;
  }
}

export async function identityPost(endpoint, payload) {
  const apiKey = getApiKey();
  const res = await fetch(`${IDENTITY_BASE}/${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = String(data?.error?.message || '').split(':')[0].trim();
    const err = new Error(code || 'Authentication error');
    err.status = res.status >= 400 && res.status < 500 ? 400 : 502;
    err.fbMessage = code;
    throw err;
  }
  return data;
}

function parseServiceAccount() {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    return raw.startsWith('{')
      ? JSON.parse(raw)
      : JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

async function getOAuthAccessToken() {
  const now = Date.now();
  if (oauthCache.token && now < oauthCache.expiresAt - 60000) {
    return oauthCache.token;
  }
  const sa = parseServiceAccount();
  if (!sa || !sa.client_email || !sa.private_key) return '';

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const b64u = (obj) =>
    Buffer.from(JSON.stringify(obj))
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

  const unsigned =
    b64u({ alg: 'RS256', typ: 'JWT' }) +
    '.' +
    b64u({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp,
      scope:
        'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database',
    });

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const sig = signer
    .sign(sa.private_key)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: `${unsigned}.${sig}`,
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) return '';
  const data = await res.json();
  if (data && data.access_token) {
    oauthCache = {
      token: data.access_token,
      expiresAt: now + (Number(data.expires_in) || 3600) * 1000,
    };
    return data.access_token;
  }
  return '';
}

async function resolveAuthQuery(userIdToken) {
  const secret = String(process.env.FIREBASE_DATABASE_SECRET || '').trim();
  if (secret) return `?auth=${encodeURIComponent(secret)}`;

  const saToken = await getOAuthAccessToken();
  if (saToken) return `?access_token=${encodeURIComponent(saToken)}`;

  if (userIdToken) return `?auth=${encodeURIComponent(userIdToken)}`;
  return '';
}

function encodePath(dbPath) {
  return String(dbPath || '')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function rtdbFetch(method, dbPath, body, userIdToken) {
  const base = getDbBase();
  const qs = await resolveAuthQuery(userIdToken);
  const url = `${base}/${encodePath(dbPath)}.json${qs}`;
  const init = {
    method,
    headers: { Accept: 'application/json' },
  };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Database ${method} failed (${res.status}): ${text.slice(0, 120)}`);
    err.status = res.status >= 400 && res.status < 500 ? res.status : 502;
    throw err;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export function rtdbGet(dbPath, userIdToken) {
  return rtdbFetch('GET', dbPath, undefined, userIdToken);
}

export function rtdbSet(dbPath, data, userIdToken) {
  return rtdbFetch('PUT', dbPath, data, userIdToken);
}

export function rtdbPatch(dbPath, data, userIdToken) {
  return rtdbFetch('PATCH', dbPath, data, userIdToken);
}

export function rtdbPush(dbPath, data, userIdToken) {
  return rtdbFetch('POST', dbPath, data, userIdToken);
}

export async function createUserNodeOnServer(user, name) {
  const uid = user.uid;
  const email = user.email;
  const now = Date.now();
  const emailKey = emailToKey(email);
  const dailyMap = buildDailyMap(90);

  await rtdbSet(
    `users/${emailKey}`,
    {
      profile: {
        email,
        name: name || user.name || email.split('@')[0],
        uid,
        createdAt: now,
        lastLogin: now,
        welcomeBonus: 1,
      },
      dashboard: {
        dailyEarning: 1,
        dailyCPM: 1,
        totalEarning: 1,
        totalImpressions: 0,
        overallCPM: 1,
        withdrawnAmount: 0,
        daily: dailyMap,
      },
      wallet: {
        currentBalance: 1,
        pendingBalance: 0,
        totalWithdrawn: 0,
        withdrawalRequests: [],
      },
      links: {
        telegram: { totalLinks: 0, activeLinks: 0, totalClicks: 0, list: [] },
        website: { totalLinks: 0, activeLinks: 0, totalClicks: 0, list: [] },
      },
    },
    user.idToken,
  );

  const todayKey = new Date().toISOString().slice(0, 10);
  await rtdbPatch(
    `users/${emailKey}/dashboard/daily/${todayKey}`,
    { impressions: 0, cpm: 1000, earning: 1 },
    user.idToken,
  );
}

export async function ensureUserNodeOnServer(user, explicitName) {
  const emailKey = user.emailKey;
  const data = await rtdbGet(`users/${emailKey}`, user.idToken);
  const now = Date.now();

  if (!data) {
    await createUserNodeOnServer(
      user,
      explicitName || user.name || user.email.split('@')[0] || user.email,
    );
    return { mode: 'new', created: true };
  }

  const updates = {};
  if (data.profile) {
    updates['profile/lastLogin'] = now;
  } else {
    updates['profile'] = {
      email: user.email,
      name: explicitName || user.name || user.email.split('@')[0] || user.email,
      uid: user.uid,
      createdAt: data.profile?.createdAt || now,
      lastLogin: now,
    };
  }

  if (!data.dashboard) {
    updates['dashboard'] = {
      dailyEarning: 0,
      dailyCPM: 0,
      totalEarning: 0,
      totalImpressions: 0,
      overallCPM: 0,
      withdrawnAmount: 0,
      daily: buildDailyMap(90),
    };
  }

  if (!data.wallet) {
    updates['wallet'] = {
      currentBalance: 0,
      pendingBalance: 0,
      totalWithdrawn: 0,
      withdrawalRequests: [],
    };
  }

  if (!data.links) {
    updates['links'] = {
      telegram: { totalLinks: 0, activeLinks: 0, totalClicks: 0, list: [] },
      website: { totalLinks: 0, activeLinks: 0, totalClicks: 0, list: [] },
    };
  }

  if (Object.keys(updates).length > 0) {
    await rtdbPatch(`users/${emailKey}`, updates, user.idToken);
  }

  return { mode: 'existing', created: false };
}

export async function attachReferralOnServer(user, refCode) {
  const code = String(refCode || '').trim().toUpperCase();
  if (!code || !/^[A-Z0-9_-]{1,32}$/.test(code)) return false;

  const codeData = await rtdbGet(`referrals/${code}`, user.idToken).catch(() => null);
  if (!codeData || !codeData.email) {
    await rtdbSet(`referrals/unknown/${code}/used/${user.uid}`, Date.now(), user.idToken).catch(
      () => {},
    );
    return false;
  }

  const reEk = user.emailKey;
  const refEk = emailToKey(codeData.email);
  if (refEk === reEk) return false;

  const ownCode = await rtdbGet(`users/${reEk}/referral/refCode`, user.idToken).catch(() => null);
  if (ownCode) return false;

  await Promise.all([
    rtdbPatch(
      `referrals/${code}`,
      { [`users/${reEk}`]: { email: user.email, createdAt: Date.now() } },
      user.idToken,
    ),
    rtdbSet(`users/${reEk}/referral/refCode`, code, user.idToken),
  ]);
  return true;
}
