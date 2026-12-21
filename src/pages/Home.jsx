import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BrandMark from '../components/BrandMark';
import styles from './Home.module.css';

function useCountUp(target, duration = 1600, started = true) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!started) return;
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min((now - t0) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, started]);
  return value;
}

function useReveal() {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setVisible(true); io.disconnect(); } },
      { threshold: 0.12 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible];
}

const FEATURES = [
  { icon: '🔗', title: 'Instant Short Links', desc: 'Long URL paste karo — chhota, clean, trackable link turant ban jata hai.' },
  { icon: '📊', title: 'Live Stats', desc: 'Har click, impression aur source real-time dashboard me — bina refresh.' },
  { icon: '💰', title: 'CPM Earning', desc: 'Har 1000 valid views par payout. Daily, total aur country-wise rates clear.' },
  { icon: '🪙', title: 'Wallet & Payout', desc: 'Balance ek jagah, withdrawal requests trackable — sab automatic.' },
  { icon: '🤖', title: 'AI-Quality Traffic', desc: 'Fake aur bot traffic filter hota hai — sirf valid impressions ginte jate hain.' },
  { icon: '⚡', title: 'Blazing Fast', desc: 'Edge delivery + smart redirect — seconds me results, zero lag.' },
];

const CPM_ROWS = [
  { flag: '🇺🇸', name: 'United States', rate: '$8.50 - $12.00', tier: 'Premium' },
  { flag: '🇬🇧', name: 'United Kingdom', rate: '$7.00 - $10.50', tier: 'Premium' },
  { flag: '🇨🇦', name: 'Canada', rate: '$6.50 - $9.50', tier: 'Premium' },
  { flag: '🇦🇺', name: 'Australia', rate: '$6.00 - $9.00', tier: 'Premium' },
  { flag: '🇩🇪', name: 'Germany', rate: '$5.50 - $8.00', tier: 'High' },
  { flag: '🇫🇷', name: 'France', rate: '$5.00 - $7.50', tier: 'High' },
  { flag: '🇳🇱', name: 'Netherlands', rate: '$4.50 - $7.00', tier: 'High' },
  { flag: '🇸🇪', name: 'Sweden', rate: '$4.50 - $7.00', tier: 'High' },
  { flag: '🇯🇵', name: 'Japan', rate: '$4.00 - $6.50', tier: 'High' },
  { flag: '🇸🇬', name: 'Singapore', rate: '$4.00 - $6.00', tier: 'High' },
  { flag: '🇮🇹', name: 'Italy', rate: '$3.50 - $5.50', tier: 'Medium' },
  { flag: '🇪🇸', name: 'Spain', rate: '$3.50 - $5.50', tier: 'Medium' },
  { flag: '🇮🇳', name: 'India', rate: '$1.50 - $3.00', tier: 'Medium' },
  { flag: '🇧🇷', name: 'Brazil', rate: '$1.20 - $2.50', tier: 'Medium' },
  { flag: '🇲🇽', name: 'Mexico', rate: '$1.00 - $2.00', tier: 'Standard' },
  { flag: '🇵🇭', name: 'Philippines', rate: '$0.80 - $1.80', tier: 'Standard' },
  { flag: '🇻🇳', name: 'Vietnam', rate: '$0.70 - $1.50', tier: 'Standard' },
  { flag: '🇮🇩', name: 'Indonesia', rate: '$0.60 - $1.20', tier: 'Standard' },
  { flag: '🇵🇰', name: 'Pakistan', rate: '$0.50 - $1.00', tier: 'Standard' },
  { flag: '🇧🇩', name: 'Bangladesh', rate: '$0.40 - $0.80', tier: 'Standard' },
];

function tierClass(tier) {
  if (tier === 'Premium') return styles.tierPremium;
  if (tier === 'High') return styles.tierHigh;
  if (tier === 'Medium') return styles.tierMedium;
  return styles.tierStandard;
}

function Reveal({ children, className = '', delay = 0 }) {
  const [ref, visible] = useReveal();
  return (
    <div
      ref={ref}
      className={`${styles.reveal} ${visible ? styles.revealVisible : ''} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

function WelcomeOverlay({ onClose }) {
  return (
    <div className={styles.welcomeOverlay}>
      <div className={styles.welcomeCard}>
        <button type="button" className={styles.welcomeClose} onClick={onClose} aria-label="Close">✕</button>

        <div className={styles.coinStage} aria-hidden>
          <div className={styles.coinGlow} />
          <div className={styles.coin}>
            <span className={styles.coinFace}>$1</span>
          </div>
          <span className={`${styles.spark} ${styles.spark1}`}>✦</span>
          <span className={`${styles.spark} ${styles.spark2}`}>✦</span>
          <span className={`${styles.spark} ${styles.spark3}`}>✦</span>
        </div>

        <div className={styles.welcomeKicker}>WELCOME TO TSHORTNER</div>
        <div className={styles.welcomeAmount}>
          $1 <span className={styles.welcomeAmountLabel}>Bonus</span>
        </div>
        <p className={styles.welcomeText}>
          Naye member ka apna welcome bonus. Abhi free account banao aur
          earning shuru karo — links, stats, sab ek panel me.
        </p>

        <div className={styles.welcomeBtns}>
          <Link to="/signup" className={`${styles.btn} ${styles.btnPrimary}`} onClick={onClose}>
            Claim $1 &amp; Start Now
          </Link>
          <button type="button" className={styles.welcomeSkip} onClick={onClose}>
            Abhi nahi
          </button>
        </div>
      </div>
    </div>
  );
}

function Home() {
  const { user, loading: authLoading, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState('success');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showWelcome, setShowWelcome] = useState(() => {
    try {
      if (localStorage.getItem('ts_has_account') === '1') return false;
      if (localStorage.getItem('ts_wlcm') === '1') return false;
      if (sessionStorage.getItem('ts_wlcm') === '1') return false;
      return true;
    } catch {
      return true;
    }
  });

  const closeWelcome = () => {
    setShowWelcome(false);
    try {
      sessionStorage.setItem('ts_wlcm', '1');
      localStorage.setItem('ts_wlcm', '1');
    } catch {}
  };

  const users = useCountUp(52400);
  const links = useCountUp(1284000);
  const clicks = useCountUp(96300000);
  const liveNow = useCountUp(600, 2200);

  useEffect(() => {
    if (user) navigate('/dashboard');
  }, [user, navigate]);

  const showMsg = (text, type = 'success') => { setMsg(text); setMsgType(type); };

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setMsg('');
    try {
      const result = await googleLogin();
      showMsg(result.mode === 'new'
        ? 'Account created successfully! Dashboard open ho raha hai...'
        : 'Account loaded successfully! Dashboard open ho raha hai...', 'success');
      setTimeout(() => navigate('/dashboard'), 1500);
    } catch (err) {
      console.error('Google login error:', err);
      let errorMsg = 'Google login fail ho gaya.';
      if (err.code === 'auth/unauthorized-domain') {
        errorMsg = 'Google login abhi enabled nahi hai — thodi der baad dobara try karo.';
      }
      showMsg(errorMsg, 'error');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      {!authLoading && !user && showWelcome && <WelcomeOverlay onClose={closeWelcome} />}

      {/* Simple professional background */}
      <div className={styles.bgGlow} aria-hidden />

      <header className={styles.topNav}>
        <div className={styles.topNavInner}>
          <div className={styles.brand}>
            <BrandMark size={42} className={styles.brandLogoImg} />
            <div>
              <div className={styles.brandTextMain}>
                TShortner India
                <span className={styles.brandDot} />
              </div>
              <div className={styles.brandTextSub}>Smart URL &amp; Earning Panel</div>
            </div>
          </div>
          <nav className={styles.topNavLinks}>
            <Link to="/refrel">Referral</Link>
            <Link to="/login">Login</Link>
            <Link to="/signup">Signup</Link>
            <Link to="/dashboard" className={styles.navCta}>Dashboard</Link>
          </nav>
        </div>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.liveBadge}>
            <span className={styles.liveDot} />
            <span className={styles.liveNumber}>{liveNow.toLocaleString('en-IN')}</span>
            <span className={styles.liveLabel}>LIVE NOW</span>
          </div>
          <div className={styles.badge}>
            <span className={styles.badgePulse} />
            India ka AI-powered Short Link Earning Panel
          </div>
          <h1 className={styles.heroTitle}>
            Traffic ko <span className={styles.gradText}>tracked earning</span> me badlo
          </h1>
          <p className={styles.heroText}>
            Short links, live stats aur wallet — ek premium panel se. Share karo,
            clicks track hote hain, payout clear rehta hai.
          </p>

          <div className={styles.heroCtas}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGoogle} ${styles.heroGoogle}`}
              onClick={handleGoogleLogin}
              disabled={googleLoading}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              {googleLoading ? 'Connecting…' : 'Continue with Google'}
            </button>
            <div className={styles.heroSecondary}>
              <Link to="/login" className={`${styles.btn} ${styles.btnPrimary}`}>Login</Link>
              <Link to="/signup" className={`${styles.btn} ${styles.btnOutline}`}>Create Account</Link>
            </div>
          </div>

          {msg ? (
            <div className={`${styles.msg} ${msgType === 'error' ? styles.error : styles.success}`}>
              {msg}
            </div>
          ) : null}

          <p className={styles.heroMini}>
            Google se pehli baar login = account auto create. Purana data same email pe load hota hai.
          </p>
        </div>

        <div className={styles.statsStrip}>
          <div className={styles.statItem}>
            <div className={styles.statValue}>
              <span className={styles.livePulse}>●</span> {liveNow.toLocaleString('en-IN')}
            </div>
            <div className={styles.statLabel}>Live Right Now</div>
          </div>
          <div className={styles.statDivider} />
          <div className={styles.statItem}>
            <div className={styles.statValue}>{users.toLocaleString('en-IN')}+</div>
            <div className={styles.statLabel}>Active Users</div>
          </div>
          <div className={styles.statDivider} />
          <div className={styles.statItem}>
            <div className={styles.statValue}>{(links / 1000).toFixed(0)}K+</div>
            <div className={styles.statLabel}>Short Links</div>
          </div>
          <div className={styles.statDivider} />
          <div className={styles.statItem}>
            <div className={styles.statValue}>{(clicks / 1000000).toFixed(1)}M+</div>
            <div className={styles.statLabel}>Tracked Clicks</div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className={styles.features}>
        <Reveal>
          <h2 className={styles.sectionTitle}>
            Ek Panel, <span className={styles.gradText}>Har Cheez</span>
          </h2>
          <p className={styles.sectionSub}>
            Shortner, tracking, earning aur payout — sab ek jagah, super smooth.
          </p>
        </Reveal>

        <div className={styles.featuresGrid}>
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 90}>
              <div className={styles.featureCard}>
                <div className={styles.featureIcon}>{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className={styles.howSection}>
        <Reveal>
          <h2 className={styles.sectionTitle}>
            Kaise <span className={styles.gradText}>Kaam Karta Hai?</span>
          </h2>
        </Reveal>
        <div className={styles.stepsRow}>
          {['Long URL paste karo — movie, file, Terabox, koi bhi link',
            'System chhota, clean short link generate karta hai',
            'Click par impression track hota hai, phir redirect — earning add'].map((s, i) => (
            <Reveal key={i} delay={i * 140}>
              <div className={styles.stepCard}>
                <div className={styles.stepNumber}>{i + 1}</div>
                <p>{s}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={200}>
          <div className={styles.earningCallout}>
            <div>
              <h3>💰 CPM Earning System</h3>
              <p>
                <strong>Har 1000 valid views</strong> par payout — sirf quality traffic.
                Fake / bot filter hota hai, isliye earnings stable aur genuine rehti hain.
              </p>
            </div>
            <Link to="/signup" className={`${styles.btn} ${styles.btnPrimary}`}>
              Free Me Shuru Karo
            </Link>
          </div>
        </Reveal>
      </section>

      {/* CPM Rates */}
      <section className={styles.cpmSection}>
        <Reveal>
          <h2 className={styles.sectionTitle}>
            Country-wise <span className={styles.gradText}>CPM Rates</span>
          </h2>
          <p className={styles.sectionSub}>
            Quality traffic aur country ke base par rates decide hote hain.
          </p>
        </Reveal>

        <Reveal delay={120}>
          <div className={styles.cpmTableWrapper}>
            <table className={styles.cpmTable}>
              <thead>
                <tr>
                  <th>Country</th>
                  <th>CPM Rate (USD)</th>
                  <th>Tier</th>
                </tr>
              </thead>
              <tbody>
                {CPM_ROWS.map((r) => (
                  <tr key={r.name}>
                    <td><span className={styles.flag}>{r.flag}</span> {r.name}</td>
                    <td className={tierClass(r.tier)}>{r.rate}</td>
                    <td><span className={`${styles.tierBadge} ${tierClass(r.tier)}`}>{r.tier}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>

        <Reveal delay={200}>
          <div className={styles.cpmNote}>
            <strong>Note:</strong> Ye rates approximate hain aur quality, traffic source,
            aur performance ke base par vary kar sakte hain. Actual rates account
            performance aur traffic quality ke hisab se decide hote hain.
          </div>
        </Reveal>
      </section>

      {/* Final CTA */}
      <section className={styles.ctaSection}>
        <Reveal>
          <div className={styles.ctaCard}>
            <h2 className={styles.ctaTitle}>
              Aaj hi apna <span className={styles.gradText}>Earning Panel</span> start karo
            </h2>
            <p className={styles.ctaText}>Free signup, Google se 30 second me — links banao, kamai shuru karo.</p>
            <div className={styles.ctaBtns}>
              <button type="button" className={`${styles.btn} ${styles.btnGoogle}`} onClick={handleGoogleLogin} disabled={googleLoading}>
                <span className={styles.g}>G</span> Continue with Google
              </button>
              <Link to="/signup" className={`${styles.btn} ${styles.btnPrimary}`}>Create Account</Link>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Ecosystem Clearing — TShortner ke saare parts kaise milkar kaam karte hain */}
      <section className={styles.ecoSection}>
        <Reveal>
          <h2 className={styles.sectionTitle}>
            TShortner <span className={styles.gradText}>Ecosystem</span>
          </h2>
          <p className={styles.sectionSub}>
            Ek system, teen cheezein — web panel, Telegram bots aur Android player. Sab
            ek hi data par chalte hain, isliye earning har jagah sync rehti hai.
          </p>
        </Reveal>

        <div className={styles.ecoGrid}>
          <Reveal delay={80}>
            <div className={styles.ecoCard}>
              <div className={styles.ecoIcon} aria-hidden>🌐</div>
              <h3>tshortner.in (Web Panel)</h3>
              <p>
                Main dashboard yahi hai — signup, short links banao, live stats dekho,
                wallet se withdraw karo. Referral link share karo, referred users ki
                10% kamai aapki. Saara data aapke account se securely jude rehta hai.
              </p>
              <div className={styles.ecoTag}>Web · React</div>
            </div>
          </Reveal>

          <Reveal delay={160}>
            <div className={styles.ecoCard}>
              <div className={styles.ecoIcon} aria-hidden>🤖</div>
              <h3>DShortner (Telegram Bots)</h3>
              <p>
                <strong>/start</strong> bhejo aur apna registered email de do — bot
                automatically aapke account se link jod deta hai. Phir Terabox / Diskwale
                link bhejo, bot turant ek short link bana deta hai. Visitor par click
                hone par pehle ad page khulta hai, phir asli video — aur earning seedha
                aapke panel me add ho jaati hai. Bots: <em>dshortner, dshortner1,
                dshortner3</em> + Terabox wale <em>tshortner1/2</em>.
              </p>
              <div className={styles.ecoTag}>Telegram · Python</div>
            </div>
          </Reveal>

          <Reveal delay={240}>
            <div className={styles.ecoCard}>
              <div className={styles.ecoIcon} aria-hidden>📱</div>
              <h3>T-Player (Android App)</h3>
              <p>
                Link par tap karte hi <strong>T-Player</strong> khol jata hai aur video
                app ke andar play ho jaati hai — koi third-party page nahi. Aapke
                share kiye links par tap karte hi app me video khul jaati hai, device
                ki apni media library bhi manage karta hai, aur ads se earning hoti
                hai.
              </p>
              <div className={styles.ecoTag}>Android · Flutter</div>
            </div>
          </Reveal>
        </div>

        <Reveal delay={120}>
          <div className={styles.ecoFlow}>
            <span className={styles.ecoFlowStep}>Link bhejo (Bot)</span>
            <span className={styles.ecoFlowArrow}>→</span>
            <span className={styles.ecoFlowStep}>Short + Ad Page</span>
            <span className={styles.ecoFlowArrow}>→</span>
            <span className={styles.ecoFlowStep}>Video Play (T-Player)</span>
            <span className={styles.ecoFlowArrow}>→</span>
            <span className={styles.ecoFlowStep}>Earning Panel Me</span>
          </div>
        </Reveal>
      </section>

      <footer className={styles.miniFooter}>
        © <span>{new Date().getFullYear()}</span> TShortner
        <div style={{ marginTop: '0.5rem' }}>
          <Link to="/privacy">Privacy Policy</Link> •
          <Link to="/terms">Terms &amp; Conditions</Link>
        </div>
        <div className={styles.footerSmallText}>Safe short-link panel — quality traffic only.</div>
      </footer>
    </div>
  );
}

export default Home;
