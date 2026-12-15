import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Hls from 'hls.js';
import { db as fdb } from '../firebase/config';
import { ref, runTransaction, update as fbUpdate } from 'firebase/database';
import styles from './VideoPlayer.module.css';

// Firebase — owner + R2 video (bot se save hoti hai: allLinks/<id>/r2)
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
function isHlsSrc(src) {
  return String(src || '').split('?')[0].toLowerCase().endsWith('.m3u8');
}

const PLAY_STORE_URL = (id) =>
  `https://play.google.com/store/apps/details?id=in.tshortner.t_player&referrer=ts_v_${encodeURIComponent(id)}`;

export default function VideoPlayer() {
  const { id } = useParams();
  const validId = isValidId(id) ? String(id).trim() : '';

  const [r2, setR2] = useState(null);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [playingTPlayer, setPlayingTPlayer] = useState(false);

  const videoRef = useRef(null);
  const hlsRef = useRef(null);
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
  // page open (view) par 1, click (play/deep-link/install) par 1. Admin panel
  // /video-views me playerAnalytics/videos/{date}/{id} se padhta hai.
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

  // allLinks/<id> → owner + R2 video (bot /dl se save hota hai)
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
        if (data.r2 && typeof data.r2 === 'object' && data.r2.url) setR2(data.r2);
      })
      .catch(() => {});
  }, [validId]);

  const videoSrc = r2 && r2.url ? String(r2.url) : '';
  const hls = useMemo(() => isHlsSrc(videoSrc), [videoSrc]);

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

  // Android? Android par app ko direct handoff dete hain (no countdown / no ad-seconds).
  const isAndroid = useMemo(
    () => /android/i.test(navigator.userAgent || ''),
    []
  );

  // Android: TURANT deep-link fire karo. App installed hai → browser background
  // (visibilitychange se app takeover) ho jayega. Koi second/countdown NAHI —
  // options ("Install T-Player" + "Visit") turant dikhte hain.
  useEffect(() => {
    if (!isAndroid || !validId) return undefined;
    window.location.href = `tshortner://video/${encodeURIComponent(validId)}`;
    return undefined;
  }, [isAndroid, validId]);

  // Web (Desktop/iOS): R2 ready = TURANT auto-play (koi ad-seconds/countdown nahi).
  // Android par web-play sirf "Visit" button se.
  useEffect(() => {
    if (!validId || !videoSrc || isAndroid) return;
    track('play_click', { via: 'autostart', type: hls ? 'hls' : 'mp4' });
    recordVideo('click');
    setPlayingTPlayer(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAndroid, videoSrc]);

  // Android + app nahi → "Visit" dabane par web me hi video kholo
  const visitInWeb = () => {
    if (videoSrc) {
      track('play_click', { via: 'visit_button', type: hls ? 'hls' : 'mp4' });
      recordVideo('click');
      setPlayingTPlayer(true);
    }
  };

  // T Player video (MP4 native / m3u8 via hls.js)
  useEffect(() => {
    const video = videoRef.current;
    if (!playingTPlayer || !video || !videoSrc) return undefined;
    if (hls && Hls.isSupported()) {
      const inst = new Hls();
      hlsRef.current = inst;
      inst.loadSource(videoSrc);
      inst.attachMedia(video);
      inst.on(Hls.Events.MANIFEST_PARSED, () => videoRef.current?.play().catch(() => {}));
    } else {
      // MP4 native, ya hls.js ka saathi (Safari native HLS)
      video.src = videoSrc;
      video.play().catch(() => {});
    }
    return () => {
      if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
      video.removeAttribute('src');
      try { video.load(); } catch (e) { /* noop */ }
    };
  }, [playingTPlayer, videoSrc, hls]);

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

  const showVideo = playingTPlayer || videoSrc;
  // Android par turant direct options (Install + Visit). Koi timer/countdown NAHI.
  // Deep-link background me fire ho chuka hai — app installed hai toh khud takeover
  // kar legi (browser background). Nahi hai toh yahi options dikhe.
  // "Visit" dabane par (playingTPlayer=true) options hat ke video aata hai.
  const androidMissing = isAndroid && !playingTPlayer;

  return (
    <div className={styles.wrap}>
      <div className={styles.box}>
        <div className={styles.brand}>
          <span className={styles.brandDot} aria-hidden />
          TShortner Player
        </div>
        <p className={styles.sub}>Apna video abhi kholo</p>

        {androidMissing ? (
          <div className={styles.appHandoff}>
            <div className={styles.appHandoffBadge}>T-Player</div>
            <p>
              {isAndroid
                ? 'App nahi khuli? Direct option chuno:'
                : 'Video T-Player par khulta hai:'}
            </p>
            <div className={styles.appOptions}>
              <a
                className={styles.cta}
                href={PLAY_STORE_URL(validId)}
                onClick={() => { track('redirect', { to: 'play_store', via: 'install_btn' }, true); recordVideo('click'); }}
              >
                ⬇ Install T-Player
              </a>
              <button
                type="button"
                className={styles.cta}
                onClick={visitInWeb}
                disabled={!videoSrc}
              >
                ▶ Visit
              </button>
            </div>
            {!videoSrc ? <p className={styles.hint}>Video abhi ready nahi — R2 pe upload hote hi Visit chalega.</p> : null}
          </div>
        ) : showVideo ? (
          <>
            <div className={styles.videoArea}>
              <video ref={videoRef} className={styles.videoTag} controls playsInline autoPlay />
            </div>
            <p className={styles.hint}>Video play ho raha hai ({hls ? 'm3u8' : 'MP4'})</p>
          </>
        ) : (
          <p className={styles.hint}>Video ready hote hi yahan play ho jayega…</p>
        )}

        <p className={styles.foot}>
          Link ID: <strong>{validId}</strong>
        </p>
        <p className={styles.footSmall}>
          Android par video T-Player app me khulta hai.
        </p>
      </div>
    </div>
  );
}
