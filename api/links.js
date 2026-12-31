import {
  verifyUser,
  rtdbGet,
  rtdbSet,
  rtdbPatch,
  rtdbPush,
  handlePreflight,
  readJsonBody,
  sendJson,
} from './_lib/fb.js';

function extractCodeFromUrl(url) {
  const match = String(url || '').match(/\/s\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

function toSortedList(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const list = Object.values(raw).filter(Boolean);
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return list;
}

async function updateGlobalAllLinks(code, longUrl, shortUrl, user) {
  const existing = await rtdbGet(`allLinks/${code}`, user.idToken);
  const now = Date.now();
  if (!existing) {
    await rtdbSet(
      `allLinks/${code}`,
      {
        code,
        originalUrl: longUrl,
        shortUrl,
        firstCreatedAt: now,
        createdAt: now,
        lastUsedAt: now,
        totalUses: 1,
        users: { [user.emailKey]: true },
      },
      user.idToken,
    );
  } else {
    const total = (Number(existing.totalUses) || 0) + 1;
    await rtdbPatch(
      `allLinks/${code}`,
      {
        lastUsedAt: now,
        totalUses: total,
        [`users/${user.emailKey}`]: true,
      },
      user.idToken,
    );
  }
}

export default async function handler(req, res) {
  if (handlePreflight(req, res, 'GET, POST, OPTIONS')) return;

  try {
    const user = await verifyUser(req, res);

    if (req.method === 'GET') {
      const [tgRaw, webRaw, planRaw] = await Promise.all([
        rtdbGet(`users/${user.emailKey}/links/telegram/list`, user.idToken).catch(() => null),
        rtdbGet(`users/${user.emailKey}/links/website/list`, user.idToken).catch(() => null),
        rtdbGet(`users/${user.emailKey}/filterPlan`, user.idToken).catch(() => null),
      ]);

      return sendJson(res, 200, {
        ok: true,
        telegramLinks: toSortedList(tgRaw),
        webLinks: toSortedList(webRaw),
        filterPlan: planRaw && typeof planRaw === 'object' ? planRaw : null,
      });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const action = String(body.action || '').trim();

      if (action === 'savePlan') {
        const enabled = !!body.enabled;
        const urlVal = String(body.url || '').trim();
        if (enabled && !/^https?:\/\//i.test(urlVal)) {
          return sendJson(res, 400, { ok: false, error: 'Enable ke liye valid http(s) URL chahiye.' });
        }
        await rtdbSet(
          `users/${user.emailKey}/filterPlan`,
          { enabled, url: urlVal, updatedAt: Date.now() },
          user.idToken,
        );
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'create') {
        const longUrl = String(body.longUrl || '').trim();
        if (!longUrl) {
          return sendJson(res, 400, { ok: false, error: 'URL empty hai.' });
        }
        const code = extractCodeFromUrl(longUrl);
        if (!code) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Yeh URL short nahi ho sakti. Valid Terabox / share link paste karo.',
          });
        }

        const shortUrl = `https://teraboxlinke.com/x/${code}`;
        const listData = await rtdbGet(`users/${user.emailKey}/links/website/list`, user.idToken);
        const existing = listData && typeof listData === 'object'
          ? Object.values(listData).find((it) => it && it.code === code)
          : null;

        if (existing) {
          await updateGlobalAllLinks(code, existing.originalUrl, existing.shortUrl, user);
          return sendJson(res, 200, { ok: true, item: existing, alreadyExists: true });
        }

        const now = Date.now();
        const dateISO = new Date(now).toISOString().slice(0, 10);
        const draftItem = {
          createdAt: now,
          date: dateISO,
          originalUrl: longUrl,
          shortUrl,
          code,
          source: 'website',
          clicks: 0,
          active: true,
          emailKey: user.emailKey,
          email: user.email,
        };
        const pushed = await rtdbPush(`users/${user.emailKey}/links/website/list`, draftItem, user.idToken);
        const newId = pushed && pushed.name ? pushed.name : `w_${now}`;
        const item = { id: newId, ...draftItem };
        await rtdbPatch(`users/${user.emailKey}/links/website/list/${newId}`, { id: newId }, user.idToken);

        const meta = (await rtdbGet(`users/${user.emailKey}/links/website`, user.idToken)) || {};
        await rtdbPatch(
          `users/${user.emailKey}/links/website`,
          {
            totalLinks: (Number(meta.totalLinks) || 0) + 1,
            activeLinks: (Number(meta.activeLinks) || 0) + 1,
            totalClicks: Number(meta.totalClicks) || 0,
          },
          user.idToken,
        );

        await updateGlobalAllLinks(code, longUrl, shortUrl, user);
        return sendJson(res, 200, { ok: true, item, alreadyExists: false });
      }

      return sendJson(res, 400, { ok: false, error: 'Unsupported action' });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Server error' });
  }
}
