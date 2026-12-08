import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Hls from 'hls.js';
import styles from './VideoPlayer.module.css';

// Firebase — owner + R2 video (bot se save hoti hai: allLinks/<id>/r2)
const FB_BASE = 'https://tshortner-in-default-rtdb.asia-southeast1.firebasedatabase.app';
const ALL_LINKS_BASE = `${FB_BASE}/allLinks`;
const FB_EVENTS_BASE = `${FB_BASE}/playerAnalytics/events`;

// Reward ad manifest — `node scripts/r2-aws.js publish-reward <file>` se auto-update hota hai
const AD_MANIFEST_URL = '/reward-ad.json';
const DEFAULT_AD = { kind: 'placeholder', src: '', waitSeconds: 7, label: 'Reward Ad' };

function isValidId(id) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(String(id || '').trim());
}
function isHlsSrc(src) {
  return String(src || '').split('?')[0].toLowerCase().endsWith('.m3u8');
}

export default function VideoPlayer() {
  const { id } = useParams();
  const validId = isValidId(id) ? String(id).trim() : '';

  const [ad, setAd] = useState(DEFAULT_AD);
  const [countdown, setCountdown] = useState(DEFAULT_AD.waitSeconds);
  const [r2, setR2] = useState(null);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [playingTPlayer, setPlayingTPlayer] = useState(false);

  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const startRef = useRef(Date.now());
  const sessionRef = useRef('');
  const seqRef = useRef(0);

  // Reward ad manifest (R2 / public) — load
  useEffect(() => {
    fetch(AD_MANIFEST_URL, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : DEFAULT_AD))
      .then((m) => {
        const a = { ...DEFAULT_AD, ...(m && typeof m === 'object' ? m : {}) };
        a.waitSeconds = Number(a.waitSeconds) || DEFAULT_AD.waitSeconds;
        setAd(a);
        setCountdown(a.waitSeconds);
      })
      .catch(() => {});
  }, []);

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
    track(ad.kind === 'iframe' ? 'ad_shown' : 'gate_shown', { adType: ad.kind, adSrc: ad.src ? 'r2' : 'placeholder' });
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

  // Countdown
  useEffect(() => {
    if (!validId || countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown, validId]);

  // Android? Android par app ko handoff dete hain (installed → app play,
  // not installed → Play Store). Desktop/iOS par in-web direct play.
  const isAndroid = useMemo(
    () => /android/i.test(navigator.userAgent || ''),
    []
  );

  // Bilkul direct: koi "Play with T Player / Play with Terabox" button nahi.
  // Android → app handoff (installed → app me play, nahi → Play Store).
  // Baaki (desktop/iOS) → ad ke baad web me hi auto-play.
  // Android: AD countdown khatam hone ke baad T-Player app handoff
  // (ad dikhe → phir app, installed → app me play, nahi → Play Store)
  useEffect(() => {
    if (!isAndroid || !validId || countdown > 0) return undefined;
    const deep = `tshortner://video/${encodeURIComponent(validId)}`;
    const store =
      `https://play.google.com/store/apps/details?id=in.tshortner.t_player&referrer=ts_v_${encodeURIComponent(validId)}`;
    let appTookOver = false;
    const onVis = () => {
      if (document.visibilityState === 'hidden') appTookOver = true;
    };
    document.addEventListener('visibilitychange', onVis);
    const t = setTimeout(() => {
      document.removeEventListener('visibilitychange', onVis);
      if (!appTookOver) window.location.replace(store);
    }, 2500);
    window.location.href = deep; // app installed hai to app khul jayega
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isAndroid, validId, countdown]);

  // Web: ad ke baad R2 ready = auto play
  useEffect(() => {
    if (isAndroid || countdown > 0 || !videoSrc) return;
    track('play_click', { via: 'autostart', type: hls ? 'hls' : 'mp4' });
    setPlayingTPlayer(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAndroid, countdown, videoSrc]);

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

  const adMedia = () => {
    if (ad.kind === 'image' && ad.src) return <img className={styles.adMedia} src={ad.src} alt={ad.label} />;
    if (ad.kind === 'video' && ad.src) return <video className={styles.adMedia} src={ad.src} autoPlay muted loop playsInline />;
    if (ad.kind === 'iframe' && ad.src) return <iframe className={styles.adIframe} src={ad.src} title={ad.label} allow="encrypted-media; fullscreen" allowFullScreen />;
    return (
      <div className={styles.adPlaceholder}>
        <span className={styles.adBadge}>{ad.label}</span>
        <p>Ad load ho raha hai…</p>
      </div>
    );
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.box}>
        <div className={styles.brand}>
          <span className={styles.brandDot} aria-hidden />
          TShortner Player
        </div>
        <p className={styles.sub}>Reward dekho, phir apna video play karo</p>

        {countdown > 0 ? (
          <>
            <div className={styles.adSlot} aria-label={ad.label}>{adMedia()}</div>
            <div className={styles.timer}>
              <span className={styles.timerNum}>{countdown}</span>
              <span className={styles.timerLabel}>second baad video khulega</span>
            </div>
          </>
        ) : isAndroid ? (
              <div className={styles.appHandoff}>
                <div className={styles.appHandoffBadge}>T-Player</div>
                <p>App khol rahe hain…</p>
                <a
                  className={styles.cta}
                  href={`https://play.google.com/store/apps/details?id=in.tshortner.t_player&referrer=ts_v_${encodeURIComponent(validId)}`}
                  onClick={() => track('redirect', { to: 'play_store', via: 'fallback' }, true)}
                >
                  App install nahi hui? Google Play se kholo
                </a>
              </div>
            ) : (
              <>
                {(playingTPlayer || videoSrc) && (
                  <div className={styles.videoArea}>
                    <video ref={videoRef} className={styles.videoTag} controls playsInline autoPlay />
                  </div>
                )}
                {!videoSrc ? (
                  <p className={styles.hint}>
                    Video ready nahi hai. Thodi der baad refresh karo.
                  </p>
                ) : (
                  <p className={styles.hint}>Video play ho raha hai ({hls ? 'm3u8' : 'MP4'})</p>
                )}
              </>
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
