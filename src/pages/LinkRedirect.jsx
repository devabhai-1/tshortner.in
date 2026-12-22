import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import styles from './VideoPlayer.module.css';

const API_BASES = [
  'https://api.tshortner.in/api',
  'https://api1.tshortner.in/api',
];

function isValidId(id) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(String(id || '').trim());
}

const PLAY_STORE_URL = (id) =>
  `https://play.google.com/store/apps/details?id=in.tshortner.t_player&referrer=ts_l_${encodeURIComponent(id)}`;

function postTrack(idx, payload) {
  if (idx >= API_BASES.length) return;
  fetch(`${API_BASES[idx]}/link-track`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: payload,
    keepalive: true,
  })
    .then((r) => {
      if (!r || !r.ok) throw new Error('status');
    })
    .catch(() => {
      if (idx + 1 < API_BASES.length) {
        postTrack(idx + 1, payload);
      } else if (navigator.sendBeacon) {
        navigator.sendBeacon(`${API_BASES[0]}/link-track`, new Blob([payload], { type: 'text/plain' }));
      }
    });
}

function sendTrack(id, event) {
  try {
    postTrack(0, JSON.stringify({ id, event }));
  } catch { /* ignore */ }
}

export default function LinkRedirect() {
  const { id } = useParams();
  const validId = isValidId(id) ? String(id).trim() : '';
  const [secondsLeft, setSecondsLeft] = useState(5);
  const [creator, setCreator] = useState(null);

  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
  const isAndroid = /android/i.test(ua);
  const isInAppBrowser = /Telegram|Instagram|FBAN|FBAV|MicroMessenger|Line\/|Twitter|; wv\)/i.test(ua);

  useEffect(() => {
    if (!validId) return undefined;
    sendTrack(validId, 'web_view');

    let cancelled = false;
    const loadCreator = (idx) => {
      if (idx >= API_BASES.length || cancelled) return;
      fetch(`${API_BASES[idx]}/link-details?id=${encodeURIComponent(validId)}&limit=1`, { cache: 'no-store' })
        .then((r) => {
          if (!r || !r.ok) throw new Error('bad');
          return r.json();
        })
        .then((d) => {
          if (!cancelled && d?.ok && d?.found) {
            setCreator({
              name: String(d.creatorName || '').trim() || `User ${d.userNumber || 1}`,
              totalLinks: Number(d.totalLinks || 0) || 0,
              subscriberCount: Number(d.subscriberCount || 0) || 0,
            });
          }
        })
        .catch(() => loadCreator(idx + 1));
    };
    loadCreator(0);

    const isFirefox = /Firefox/i.test(ua);
    const enc = encodeURIComponent(validId);
    const schemeUrl = `tshortner://link/${enc}`;
    const intentUrl = `intent://link/${enc}#Intent;scheme=tshortner;package=in.tshortner.t_player;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL(validId))};end`;

    let openTracked = false;
    const markOpened = () => {
      if (!openTracked) {
        openTracked = true;
        sendTrack(validId, 'web_open_app');
      }
    };
    const onVis = () => {
      if (document.hidden) markOpened();
    };
    document.addEventListener('visibilitychange', onVis);

    let detectedInstalled = false;
    if (isAndroid && typeof navigator.getInstalledRelatedApps === 'function') {
      navigator
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.some((a) => a && a.id === 'in.tshortner.t_player')) {
            detectedInstalled = true;
            setSecondsLeft(0);
            markOpened();
            window.location.href = isInAppBrowser || isFirefox ? schemeUrl : intentUrl;
          }
        })
        .catch(() => {});
    }

    if (isAndroid && !isInAppBrowser && !isFirefox) {
      try {
        window.location.href = schemeUrl;
      } catch { /* ignore */ }
    }

    const deadline = Date.now() + 5000;
    let launched = false;
    const timer = setInterval(() => {
      const leftMs = Math.max(0, deadline - Date.now());
      const rem = Math.ceil(leftMs / 1000);
      setSecondsLeft(rem);
      if (leftMs <= 0) {
        clearInterval(timer);
        if (!launched && detectedInstalled && isAndroid) {
          launched = true;
          markOpened();
          window.location.href = isInAppBrowser || isFirefox ? schemeUrl : intentUrl;
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(timer);
    };
  }, [isAndroid, isInAppBrowser, validId]);

  const openInApp = () => {
    if (!validId || secondsLeft > 0) return;
    sendTrack(validId, 'web_open_app');
    const enc = encodeURIComponent(validId);
    if (isAndroid) {
      window.location.href =
        `intent://link/${enc}#Intent;scheme=tshortner;package=in.tshortner.t_player;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL(validId))};end`;
    } else {
      window.location.href = `tshortner://link/${enc}`;
    }
  };

  if (!validId) {
    return (
      <div className={styles.wrap}>
        <div className={styles.box}>
          <h1>Invalid link</h1>
          <p>Ye link khul nahi paya. Sahi short link use karo.</p>
          <Link to="/" className={styles.cta}>← Home</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <nav className={styles.nav}>
        <span className={styles.navDot} aria-hidden />
        <span className={styles.navTitle}>T-Shortner <b>T-Player</b></span>
      </nav>

      <div className={styles.content}>
        {isAndroid && isInAppBrowser && (
          <a
            href={`intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`}
            className={styles.actionInstall}
            style={{ textAlign: 'center', marginBottom: 4 }}
          >
            In-app browser me dikkat aaye to Open in Chrome tap karein
          </a>
        )}

        {creator && (
          <div style={{ width: '100%', padding: '10px 14px', borderRadius: 12, background: 'rgba(0,132,255,0.12)', border: '1px solid rgba(0,229,255,0.28)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>{creator.name}</span>
            <span style={{ fontSize: 12, color: '#7eeeff' }}>
              {creator.totalLinks > 0 ? `${creator.totalLinks} Videos` : 'Verified'}
            </span>
          </div>
        )}

        <div className={styles.playerBox} style={{ cursor: secondsLeft === 0 ? 'pointer' : 'default' }} onClick={openInApp}>
          <span className={styles.playerBadge}>APP ONLY ACCESS</span>
          <span className={styles.playIcon} aria-hidden>
            <strong style={{ fontSize: 28 }}>{secondsLeft > 0 ? secondsLeft : '✓'}</strong>
          </span>
          <span className={styles.playerLabel}>
            {secondsLeft > 0
              ? `Preparing in ${secondsLeft}s…`
              : 'Ready! Open in T-Player App'}
          </span>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.actionPlay}
            onClick={openInApp}
            disabled={secondsLeft > 0}
            style={{ opacity: secondsLeft > 0 ? 0.55 : 1 }}
          >
            {secondsLeft > 0 ? `⏳ Please wait ${secondsLeft}s…` : '🚀 Open in T-Player App'}
          </button>
          <a
            className={styles.actionInstall}
            href={PLAY_STORE_URL(validId)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => sendTrack(validId, 'web_install')}
          >
            ⬇ Install T-Player App (Play Store)
          </a>
        </div>

        <p className={styles.note}>
          Original link aur creator ke sabhi videos sirf <strong>T-Player App</strong> me open honge.
        </p>
      </div>
    </div>
  );
}
