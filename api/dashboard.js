import {
  verifyUser,
  rtdbGet,
  rtdbPatch,
  ensureUserNodeOnServer,
  handlePreflight,
  readJsonBody,
  sendJson,
} from './_lib/fb.js';

function kolkataDaysAgo(n) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .split('-')
    .map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  date.setUTCDate(date.getUTCDate() - n);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

function computeUserVideoViews(allVideos, emailKey) {
  const data = allVideos && typeof allVideos === 'object' ? allVideos : {};
  let totalViews = 0;
  let totalClicks = 0;
  let users = 0;
  const perLink = [];
  const dateKeys = Object.keys(data).sort();
  const lastDay = dateKeys[dateKeys.length - 1] || '';

  for (const d of dateKeys) {
    const day = data[d] || {};
    for (const id in day) {
      const node = day[id] || {};
      if (!node.owners || !node.owners[emailKey]) continue;
      const views = Number(node.views) || 0;
      const clicks = Number(node.clicks) || 0;
      totalViews += views;
      totalClicks += clicks;
      perLink.push({ id, views, clicks });
      if (d === lastDay) {
        users += Object.keys(node.viewedSessions || {}).length;
      }
    }
  }
  perLink.sort((a, b) => b.views - a.views);

  const todayNode = data[lastDay] || {};
  let tv = 0;
  let tc = 0;
  for (const id in todayNode) {
    const node = todayNode[id] || {};
    if (node.owners && node.owners[emailKey]) {
      tv += Number(node.views) || 0;
      tc += Number(node.clicks) || 0;
    }
  }

  return {
    totalViews,
    totalClicks,
    todayViews: tv,
    todayClicks: tc,
    users,
    links: perLink,
    updatedAt: Date.now(),
  };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res, 'GET, PATCH, OPTIONS')) return;

  try {
    const user = await verifyUser(req, res);

    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action');

      if (action === 'countries') {
        const rawDays = Number(getQueryParam(req, 'days')) || 1;
        const days = [1, 7, 30].includes(rawDays) ? rawDays : 1;
        const dates = Array.from({ length: days }, (_, idx) => kolkataDaysAgo(idx));
        const nodes = await Promise.all(
          dates.map((day) =>
            rtdbGet(`realtimeTraffic/days/${day}/emails/${user.emailKey}/byCountry`, user.idToken).catch(
              () => null,
            ),
          ),
        );

        const totals = new Map();
        for (const node of nodes) {
          if (!node || typeof node !== 'object') continue;
          for (const [code, row] of Object.entries(node)) {
            if (!row || typeof row !== 'object') continue;
            const hits = Number(row.hits) || 0;
            if (!hits) continue;
            const cur = totals.get(code) || { code, name: row.country || row.name || code, hits: 0 };
            cur.hits += hits;
            cur.name = row.country || row.name || cur.name;
            totals.set(code, cur);
          }
        }
        const sum = Array.from(totals.values()).reduce((t, r) => t + r.hits, 0);
        const topCountries = Array.from(totals.values())
          .sort((a, b) => b.hits - a.hits)
          .slice(0, 7)
          .map((r) => ({
            code: r.code,
            name: r.name,
            pct: sum ? Math.round((r.hits / sum) * 1000) / 10 : 0,
          }));
        return sendJson(res, 200, { ok: true, topCountries });
      }

      if (action === 'live') {
        const [filterClicksRaw, mailRoute, defaultRoute, allVideos] = await Promise.all([
          rtdbGet(`users/${user.emailKey}/filterClicks`, user.idToken).catch(() => null),
          rtdbGet(`xRouteConfig/mails/${user.emailKey}`, user.idToken).catch(() => null),
          rtdbGet('xRouteConfig/defaultMode', user.idToken).catch(() => null),
          rtdbGet('playerAnalytics/videos', user.idToken).catch(() => null),
        ]);
        const fc = filterClicksRaw && typeof filterClicksRaw === 'object' ? filterClicksRaw : {};
        const mailMode = mailRoute && mailRoute.mode ? String(mailRoute.mode).trim().toLowerCase() : null;
        const defMode = defaultRoute ? String(defaultRoute).trim().toLowerCase() : 'short';
        const effective = String(mailMode || defMode || 'short').trim().toLowerCase();
        return sendJson(res, 200, {
          ok: true,
          filterClicks: {
            total: Number(fc.total) || 0,
            daily: Number(fc.daily?.[kolkataDaysAgo(0)]) || 0,
            updatedAt: Number(fc.updatedAt) || 0,
            byDay: fc.daily && typeof fc.daily === 'object' ? fc.daily : {},
          },
          videoViews: computeUserVideoViews(allVideos, user.emailKey),
          monetizationPaused: effective === 'original',
        });
      }

      let [userData, mailRoute, defaultRoute, allVideos] = await Promise.all([
        rtdbGet(`users/${user.emailKey}`, user.idToken),
        rtdbGet(`xRouteConfig/mails/${user.emailKey}`, user.idToken).catch(() => null),
        rtdbGet('xRouteConfig/defaultMode', user.idToken).catch(() => null),
        rtdbGet('playerAnalytics/videos', user.idToken).catch(() => null),
      ]);

      if (!userData) {
        await ensureUserNodeOnServer(user);
        userData = await rtdbGet(`users/${user.emailKey}`, user.idToken);
      }

      const data = userData || {};
      const fc = data.filterClicks && typeof data.filterClicks === 'object' ? data.filterClicks : {};
      const mailMode = mailRoute && mailRoute.mode ? String(mailRoute.mode).trim().toLowerCase() : null;
      const defMode = defaultRoute ? String(defaultRoute).trim().toLowerCase() : 'short';
      const effective = String(mailMode || defMode || 'short').trim().toLowerCase();

      return sendJson(res, 200, {
        ok: true,
        profile: data.profile || {},
        dashboard: data.dashboard || {},
        wallet: {
          totalWithdrawn: Number(data.wallet?.totalWithdrawn) || 0,
        },
        filterClicks: {
          total: Number(fc.total) || 0,
          daily: Number(fc.daily?.[kolkataDaysAgo(0)]) || 0,
          updatedAt: Number(fc.updatedAt) || 0,
          byDay: fc.daily && typeof fc.daily === 'object' ? fc.daily : {},
        },
        videoViews: computeUserVideoViews(allVideos, user.emailKey),
        monetizationPaused: effective === 'original',
      });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const action = String(body.action || '').trim();

      if (action === 'dismissWelcome') {
        await rtdbPatch(`users/${user.emailKey}/profile`, { welcomeBonusSeen: true }, user.idToken);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'saveTplayerName') {
        const clean = String(body.tplayerName || '').trim().slice(0, 40);
        await rtdbPatch(`users/${user.emailKey}/profile`, { tplayerName: clean }, user.idToken);
        return sendJson(res, 200, { ok: true, tplayerName: clean });
      }

      if (action === 'saveTelegram') {
        const username = String(body.telegramUsername || '').trim().slice(0, 64);
        if (!username) {
          return sendJson(res, 400, { ok: false, error: 'Telegram username required' });
        }
        await rtdbPatch(
          `users/${user.emailKey}/profile`,
          { telegramUsername: username, telegramUsernameAt: Date.now() },
          user.idToken,
        );
        return sendJson(res, 200, { ok: true, telegramUsername: username });
      }

      return sendJson(res, 400, { ok: false, error: 'Unsupported action' });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Server error' });
  }
}
