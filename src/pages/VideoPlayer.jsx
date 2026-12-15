import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db as fdb } from '../firebase/config';
import { ref, runTransaction, update as fbUpdate } from 'firebase/database';
import styles from './VideoPlayer.module.css';

// Firebase — analytics + owner (bot se save hota hai: allLinks/<id>)
const FB_BASE = 'https://tshortner-in-default-rtdb.asia-southeast1.firebasedatabase.app';
const ALL_LINKS_BASE = `${FB_BASE}/allLinks`;
const FB_EVENTS_BASE = `${FB_BASE}/playerAnalytics/events`;
const VIDEOS_BASE = `${FB_BASE}/playerAnalytics/videos`;

function utcDateKey() {
  return new Date().toISOString().slice(0, 10);
}

function isValidId(id) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(String(id || '').trim());
}

// Play Store — referrer se install hote hi app me wahi video khulegi
const PLAY_STORE_URL = (id) =>
  `https://play.google.com/store/apps/details?id=in.tshortner.t_player&referrer=ts_v_${encodeURIComponent(id)}`;

export default function VideoPlayer() {
  const { id } = useParams();
  const validId = isValidId(id) ? String(id).trim() : '';

  const [ownerEmail, setOwnerEmail] = useState('');

  const startRef = useRef(Date.now());
  const sessionRef = useRef('');
  const seqRef = useRef(0);

  // Session id (reference player ke sath same key)
  useEffect(() => {
    try {
      let sid = sessionStorage.getItem('ts_player_sid') || '';
      if (!sid) {
        sid = 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        sessionStorage.setItem('ts_player_sid', sid);
      }
      sessionRef.current = sid;
    } catch (e) {
      sessionRef.current = 's_' + Date.now().toString(36);
    }
  }, []);

  const track = (event, meta, useBeacon) => {
    seqRef.current += 1;
    const nowIso = new Date().toISOString();
    const payload = {
      event,
      linkId: validId || '',
      sessionId: sessionRef.current,
      pageUrl: String(location.href || '').slice(0, 800),
      referrer: String(document.referrer || '').slice(0, 800),
      userAgent: String(navigator.userAgent || '').slice(0, 500),
      clientTs: nowIso,
      ts: nowIso,
      seq: seqRef.current,
      ip: '',
      ownerEmail,
      ownerResolved: !!ownerEmail,
      source: 'tshortner-video-player',
      timeOnPageMs: Date.now() - startRef.current,
      meta: meta || {},
    };
    const url = `${FB_EVENTS_BASE}/${nowIso.slice(0, 10)}.json`;
    const body = JSON.stringify(payload);
    if (useBeacon && navigator.sendBeacon) {
      try {
        navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
        return;
      } catch (e) { /* fall through */ }
    }
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: !!useBeacon, mode: 'cors' }).catch(() => {});
  };

  // Video stats — har user (session) se exactly ek baar count hota hai:
  // page open (view) par 1, click (play/install) par 1. Admin panel /video-views
  // me playerAnalytics/videos/{date}/{id} se padhta hai.
  const viewCountedRef = useRef(false);
  const clickCountedRef = useRef(false);
  const recordVideo = (kind) => {
    if (!validId || !fdb) return;
    if (kind === 'view' ? viewCountedRef.current : clickCountedRef.current) return;
    if (kind === 'view') viewCountedRef.current = true; else clickCountedRef.current = true;
    const dayKey = utcDateKey();
    const node = ref(fdb, `${VIDEOS_BASE}/${dayKey}/${encodeURIComponent(validId)}`);
    runTransaction(node.child(kind === 'view' ? 'views' : 'clicks'), (v) => (v || 0) + 1).catch(() => {});
    const upd = {};
    if (kind === 'view') upd['viewedSessions/' + sessionRef.current] = 1;
    else upd['clickSessions/' + sessionRef.current] = 1;
    if (ownerEmail) upd['owners/' + ownerEmail.replace(/\./g, ',')] = 1;
    fbUpdate(node, upd).catch(() => {});
  };

  // allLinks/<id> → owner email (analytics ke liye; video browser me nahi khulti)
  useEffect(() => {
    if (!validId) return;
    fetch(`${ALL_LINKS_BASE}/${encodeURIComponent(validId)}.json`, { mode: 'cors' })
      .then((r) => r.json())
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        let email = String(data.ownerEmail || data.email || '').trim();
        let emailKey = String(data.ownerEmailKey || data.emailKey || '').trim();
        if (!email && emailKey) email = emailKey.replace(/,/g, '.').replace(/_/g, '.');
        if (!email && data.users && typeof data.users === 'object') {
          const keys = Object.keys(data.users).filter((k) => data.users[k] && k && k !== '_unknown');
          const preferred = keys.find((k) => k.indexOf('@') !== -1) || keys[0];
          if (preferred) email = preferred.replace(/,/g, '.').replace(/_/g, '.');
        }
        if (email) setOwnerEmail(email);
      })
      .catch(() => {});
  }, [validId]);

  // Page lifecycle events
  useEffect(() => {
    if (!validId) return;
    track('page_view', { path: location.pathname });
    recordVideo('view');
    const onHide = () => { if (document.visibilityState === 'hidden') track('visibility', { state: 'hidden' }); };
    const onLeave = () => track('unload', { reason: 'pagehide' }, true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validId, ownerEmail]);

  const isAndroid = /android/i.test(navigator.userAgent || '');

  // Android: TURANT deep-link background me fire karo. App installed hai toh
  // khud takeover ho jayegi. Koi second/countdown NAHI.
  useEffect(() => {
    if (!isAndroid || !validId) return undefined;
    window.location.href = `tshortner://video/${encodeURIComponent(validId)}`;
    return undefined;
  }, [isAndroid, validId]);

  // "Play Video" = T-Player app me kholo (deep-link). Browser me video NAHI.
  const playInApp = () => {
    track('play_click', { via: 'play_btn' }, true);
    recordVideo('click');
    window.location.href = `tshortner://video/${encodeURIComponent(validId)}`;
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
        <span className={styles.navTitle}>T-Shortner <b>Player</b></span>
      </nav>

      <div className={styles.content}>
        <button
          type="button"
          className={styles.playerBox}
          onClick={playInApp}
          aria-label="Play Video T-Player"
        >
          <span className={styles.playerBadge}>T-Player</span>
          <span className={styles.playIcon} aria-hidden>
            <svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
          </span>
          <span className={styles.playerLabel}>Play Video T-Player</span>
        </button>

        <div className={styles.actions}>
          <button type="button" className={styles.actionPlay} onClick={playInApp}>
            ▶ Play Video
          </button>
          <a
            className={styles.actionInstall}
            href={PLAY_STORE_URL(validId)}
            target="_blank"
            rel="noopener"
            onClick={() => { track('redirect', { to: 'play_store', via: 'install_btn' }, true); recordVideo('click'); }}
          >
            ⬇ Get Install
          </a>
        </div>

        <p className={styles.hint}>
          Video <strong>T-Player app</strong> me khulti hai. Install nahi hai toh pehle <strong>Get Install</strong> dabao.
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
