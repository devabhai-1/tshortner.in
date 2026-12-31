import {
  rtdbGet,
  rtdbPatch,
  rtdbPush,
  handlePreflight,
  readJsonBody,
  sendJson,
} from './_lib/fb.js';

function isValidId(id) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(String(id || '').trim());
}

function getQueryParam(req, name) {
  if (req.query && req.query[name] !== undefined) return String(req.query[name]);
  try {
    const u = new URL(req.url, 'http://localhost');
    return u.searchParams.get(name) || '';
  } catch {
    return '';
  }
}

function resolveOwnerEmail(data) {
  if (!data || typeof data !== 'object') return '';
  let email = String(data.ownerEmail || data.email || '').trim();
  const emailKey = String(data.ownerEmailKey || data.emailKey || '').trim();
  if (!email && emailKey) email = emailKey.replace(/,/g, '.').replace(/_/g, '.');
  if (!email && data.users && typeof data.users === 'object') {
    const keys = Object.keys(data.users).filter((k) => data.users[k] && k && k !== '_unknown');
    const preferred = keys.find((k) => k.indexOf('@') !== -1) || keys[0];
    if (preferred) email = preferred.replace(/,/g, '.').replace(/_/g, '.');
  }
  return email;
}

export default async function handler(req, res) {
  if (handlePreflight(req, res, 'GET, POST, OPTIONS')) return;

  try {
    if (req.method === 'GET') {
      const id = getQueryParam(req, 'id').trim();
      if (!isValidId(id)) {
        return sendJson(res, 200, { ok: true, ownerEmail: '' });
      }
      const data = await rtdbGet(`allLinks/${id}`, undefined).catch(() => null);
      const ownerEmail = resolveOwnerEmail(data);
      const ownerEmailKey = ownerEmail ? ownerEmail.replace(/\./g, ',') : '';
      return sendJson(res, 200, { ok: true, ownerEmail, ownerEmailKey });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const kind = String(body.kind || 'event').trim();
      const day = new Date().toISOString().slice(0, 10);

      if (kind === 'video') {
        const id = String(body.id || '').trim();
        if (!isValidId(id)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid video id' });
        }
        const eventKind = body.eventKind === 'click' ? 'click' : 'view';
        const sessionId = String(body.sessionId || '').trim().slice(0, 80);
        const ownerEmail = String(body.ownerEmail || '').trim().slice(0, 160);

        const upd = {
          [eventKind === 'view' ? 'views' : 'clicks']: { '.sv': { increment: 1 } },
        };
        if (sessionId) {
          upd[`${eventKind === 'view' ? 'viewedSessions' : 'clickSessions'}/${sessionId}`] = 1;
        }
        if (ownerEmail) {
          upd[`owners/${ownerEmail.replace(/\./g, ',')}`] = 1;
        }

        await rtdbPatch(`playerAnalytics/videos/${day}/${id}`, upd, undefined).catch(() => {});
        return sendJson(res, 200, { ok: true });
      }

      if (kind === 'event') {
        const payload = body.payload && typeof body.payload === 'object' ? body.payload : body;
        const eventDay = String(payload.ts || payload.clientTs || '').slice(0, 10) || day;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDay)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid date' });
        }
        await rtdbPush(`playerAnalytics/events/${eventDay}`, payload, undefined).catch(() => {});
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { ok: false, error: 'Unsupported kind' });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Server error' });
  }
}
