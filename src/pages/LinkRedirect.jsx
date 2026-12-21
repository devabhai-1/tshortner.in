import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import styles from './VideoPlayer.module.css';

const API_BASE = 'https://api.tshortner.in/api';

function isValidId(id) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(String(id || '').trim());
}

// Play Store — install ke baad referrer se direct /link/<id> khulega
const PLAY_STORE_URL = (id) =>
  `https://play.google.com/store/apps/details?id=in.tshortner.t_player&referrer=ts_l_${encodeURIComponent(id)}`;

export default function LinkRedirect() {
  const { id } = useParams();
  const validId = isValidId(id) ? String(id).trim() : '';

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);

  const isAndroid = /android/i.test(navigator.userAgent || '');

  // Android: turant T-Player app ke /link/<id> screen par handoff karo
  useEffect(() => {
    if (!isAndroid || !validId) return undefined;
    window.location.href = `tshortner://link/${encodeURIComponent(validId)}`;
    return undefined;
  }, [isAndroid, validId]);

  useEffect(() => {
    if (!validId) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    fetch(`${API_BASE}/link-details?id=${encodeURIComponent(validId)}&limit=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!cancelled && j && typeof j === 'object') {
          setDetails(j);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [validId]);

  const openInApp = () => {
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

  const originalUrl = details?.originalUrl || '';

  return (
    <div className={styles.wrap}>
      <nav className={styles.nav}>
        <span className={styles.navDot} aria-hidden />
        <span className={styles.navTitle}>T-Shortner <b>Link Hub</b></span>
      </nav>

      <div className={styles.content}>
        <button
          type="button"
          className={styles.playerBox}
          onClick={openInApp}
          aria-label="Open Link in T-Player"
        >
          <span className={styles.playerBadge}>T-Player App</span>
          <span className={styles.playIcon} aria-hidden>
            <svg viewBox="0 0 24 24" width="28" height="28">
              <path
                d="M10.59 13.41c.41.39.41 1.03 0 1.42-.39.39-1.03.39-1.42 0a5.003 5.003 0 0 1 0-7.07l3.54-3.54a5.003 5.003 0 0 1 7.07 0 5.003 5.003 0 0 1 0 7.07l-1.49 1.49c.01-.82-.12-1.64-.4-2.42l.47-.48a2.982 2.982 0 0 0 0-4.24 2.982 2.982 0 0 0-4.24 0l-3.53 3.53a2.982 2.982 0 0 0 0 4.24zm2.82-4.24c.39-.39 1.03-.39 1.42 0a5.003 5.003 0 0 1 0 7.07l-3.54 3.54a5.003 5.003 0 0 1-7.07 0 5.003 5.003 0 0 1 0-7.07l1.49-1.49c-.01.82.12 1.64.4 2.42l-.47.48a2.982 2.982 0 0 0 0 4.24 2.982 2.982 0 0 0 4.24 0l3.53-3.53a2.982 2.982 0 0 0 0-4.24.973.973 0 0 1 0-1.42z"
                fill="currentColor"
              />
            </svg>
          </span>
          <span className={styles.playerLabel}>Open Original Link in App</span>
        </button>

        <div className={styles.actions}>
          <button type="button" className={styles.actionPlay} onClick={openInApp}>
            🚀 Open in T-Player
          </button>
          <a
            className={styles.actionInstall}
            href={PLAY_STORE_URL(validId)}
            target="_blank"
            rel="noopener noreferrer"
          >
            ⬇ Get Install
          </a>
        </div>

        {originalUrl ? (
          <a
            href={originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              width: '100%',
              maxWidth: '440px',
              textAlign: 'center',
              padding: '12px 16px',
              borderRadius: '14px',
              border: '1px solid rgba(0, 229, 255, 0.35)',
              background: 'rgba(0, 229, 255, 0.08)',
              color: '#7eeeff',
              fontSize: '13.5px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            🔗 Direct Open Original Link
          </a>
        ) : loading ? (
          <p className={styles.hint}>Original link load ho raha hai…</p>
        ) : null}

        <p className={styles.hint}>
          Original link aur creator ke sabhi links <strong>T-Player app</strong> me khulte hain.
          Install nahi hai toh pehle <strong>Get Install</strong> dabao.
        </p>

        <p className={styles.foot}>
          Link ID: <strong>{validId}</strong>
        </p>
        <p className={styles.footSmall}>
          © 2026 TShortner · tshortner.in
        </p>
      </div>
    </div>
  );
}
