import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ref, get, update, onValue } from 'firebase/database';
import { db } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { emailToKey, formatMoney, formatNumber, formatDateLabel, ensureUserNode } from '../firebase/utils';
import { ComposedChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import DashboardGateModals from '../components/DashboardGateModals';
import styles from './Dashboard.module.css';

const METRIC_TIP = {
  earning: { name: 'Daily Earning', fmt: (v) => `$${Number(v).toFixed(2)}` },
  impressions: { name: 'Views', fmt: (v) => `${(Number(v) * 1000).toLocaleString('en-IN')} views` },
  clicks: { name: 'Clicks', fmt: (v) => `${Number(v).toLocaleString('en-IN')} clicks` },
};

const CustomChartTooltip = ({ active, payload, label, metric }) => {
  if (active && payload && payload.length) {
    const entry = payload[0];
    const m = METRIC_TIP[metric] || METRIC_TIP.earning;
    return (
      <div className={styles.customTooltip}>
        <div className={styles.tooltipHeader}>
          <span className={styles.tooltipIcon}>📅</span>
          <span className={styles.tooltipDate}>{label}</span>
        </div>
        <div className={styles.tooltipDivider} />
        <div className={styles.tooltipBody}>
          <div className={styles.tooltipRow}>
            <div className={styles.tooltipLeft}>
              <span className={styles.tooltipDot} style={{ backgroundColor: entry.color }}></span>
              <span className={styles.tooltipName}>{m.name}</span>
            </div>
            <span className={styles.tooltipValue} style={{ color: entry.color }}>
              {m.fmt(entry.value)}
            </span>
          </div>
        </div>
      </div>
    );
  }
  return null;
};

function kolkataDaysAgo(n) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date()).split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  date.setUTCDate(date.getUTCDate() - n);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const COUNTRY_RANGES = [
  { id: '1', label: 'Aaj', days: 1 },
  { id: '7', label: '7 days', days: 7 },
  { id: '30', label: '30 days', days: 30 },
];

const CHART_METRICS = [
  {
    key: 'earning',
    name: 'Earning',
    tag: '💵',
    color: '#10b981',
    tip: (v) => `$${Number(v).toFixed(2)}`,
    yTick: (v) => `$${Number(v).toFixed(1)}`,
  },
  {
    key: 'impressions',
    name: 'Views',
    tag: '👀',
    color: '#3b82f6',
    tip: (v) => `${(Number(v) * 1000).toLocaleString('en-IN')} views`,
    yTick: (v) => `${Number(v).toFixed(1)}K`,
  },
  {
    key: 'clicks',
    name: 'Clicks',
    tag: '⚡',
    color: '#f59e0b',
    tip: (v) => `${Number(v).toLocaleString('en-IN')} clicks`,
    yTick: (v) => String(Math.round(v)),
  },
];
const CHART_METRIC_MAP = Object.fromEntries(CHART_METRICS.map((m) => [m.key, m]));

const HEAT_COLORS = [
  'rgba(148, 163, 184, 0.1)',
  'rgba(16, 185, 129, 0.22)',
  'rgba(16, 185, 129, 0.45)',
  'rgba(16, 185, 129, 0.7)',
  'rgba(52, 211, 153, 1)',
];

function heatLevel(d, maxE) {
  if (d.earning <= 0) return d.active ? 1 : 0;
  const r = maxE ? d.earning / maxE : 1;
  if (r < 0.25) return 1;
  if (r < 0.5) return 2;
  if (r < 0.75) return 3;
  return 4;
}

function useCountUp(target, duration = 1400) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min((now - t0) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

function Dashboard() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [telegramUsername, setTelegramUsername] = useState('');
  const [profileChecked, setProfileChecked] = useState(false);
  const [stats, setStats] = useState({
    dailyEarning: 0,
    dailyCPM: 0,
    totalEarning: 0,
    totalImpressions: 0,
    overallCPM: 0,
    withdrawnAmount: 0
  });
  const [dailyData, setDailyData] = useState([]);
  const [yesterdayEarning, setYesterdayEarning] = useState(0);
  const [copyFeedback, setCopyFeedback] = useState('');
  const [countryRange, setCountryRange] = useState('1');
  const [topCountries, setTopCountries] = useState([]);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [welcomeBonus, setWelcomeBonus] = useState(0);
  const [showWelcomeBonusBanner, setShowWelcomeBonusBanner] = useState(false);
  const [monetizationPaused, setMonetizationPaused] = useState(false);
  const [pausedPopupDismissed, setPausedPopupDismissed] = useState(false);
  const [tplayerNameInput, setTplayerNameInput] = useState('');
  const [tplayerNameSaving, setTplayerNameSaving] = useState(false);
  const [tplayerNameMsg, setTplayerNameMsg] = useState('');
  const [filterClicks, setFilterClicks] = useState({
    total: 0,
    daily: 0,
    updatedAt: 0,
    byDay: {},
  });
  // T-Player /video/<id> ke views/clicks (playerAnalytics/videos, writers se)
  const [videoViews, setVideoViews] = useState({
    totalViews: 0,
    totalClicks: 0,
    todayViews: 0,
    todayClicks: 0,
    users: 0,
    links: [],
    updatedAt: 0,
  });
  const [filterClickPulse, setFilterClickPulse] = useState(false);
  const [chartMetric, setChartMetric] = useState('earning');
  const [chartIntro, setChartIntro] = useState(true);
  const [metricAnim, setMetricAnim] = useState(false);

  useEffect(() => {
    if (!dailyData.length) return undefined;
    const t = setTimeout(() => setChartIntro(false), 900);
    return () => clearTimeout(t);
  }, [dailyData.length]);

  useEffect(() => {
    if (!metricAnim) return undefined;
    const t = setTimeout(() => setMetricAnim(false), 650);
    return () => clearTimeout(t);
  }, [metricAnim]);

  const switchChartMetric = (key) => {
    setChartMetric(key);
    setMetricAnim(true);
  };

  // Handle window resize for mobile detection
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const loadDashboardData = async () => {
      if (!user?.email) return;

      try {
        const email = user.email;
        const emailKey = emailToKey(email);

        const userRef = ref(db, 'users/' + emailKey);
        const snap = await get(userRef);

        if (!snap.exists()) {
          // Naya user (e.g. Google se) — RTDB node abhi create nahi hua tha
          // (popup sign-in node-create se tez ho jata hai). Yahan node banao
          // — jisme $1 welcome bonus bhi credit hota hai — phir dobara load karo.
          let healed = false;
          try {
            await ensureUserNode(user);
            healed = true; // "new" ho ya "existing" — dono me node ab exist karta hai
          } catch (healErr) {
            console.warn('Dashboard self-heal nahi ho paya:', healErr);
          }
          if (healed) {
            loadDashboardData();
            return;
          }
          setError('Aapke account ka dashboard abhi ready nahi hai — thodi der baad dobara try karo.');
          setProfileChecked(true);
          setLoading(false);
          return;
        }

        const data = snap.val() || {};
        const profile = data.profile || {};
        const savedTg = String(profile.telegramUsername || '').trim();
        setTelegramUsername(savedTg);
        setTplayerNameInput(String(profile.tplayerName || '').trim());
        setProfileChecked(true);
        const dash = data.dashboard || {};
        const wallet = data.wallet || {};
        const dailyMap = dash.daily || {};

        // Set stats (EXACT same as HTML)
        setStats({
          dailyEarning: dash.dailyEarning || 0,
          dailyCPM: dash.dailyCPM || 0,
          totalEarning: dash.totalEarning || 0,
          totalImpressions: dash.totalImpressions || 0,
          overallCPM: dash.overallCPM || 0,
          withdrawnAmount: dash.withdrawnAmount || wallet.totalWithdrawn || 0
        });
        const wbVal = Number(profile.welcomeBonus) || 0;
        setWelcomeBonus(wbVal);
        const createdMs = Number(profile.createdAt) || 0;
        const lastLoginMs = Number(profile.lastLogin) || 0;
        const hasExistingAccount =
          !createdMs ||
          (Date.now() - createdMs) > 60 * 60 * 1000 ||
          (lastLoginMs > createdMs && (lastLoginMs - createdMs) > 5 * 60 * 1000) ||
          profile.welcomeBonusSeen === true ||
          (Number(dash.totalEarning) || 0) > wbVal;
        let dismissedWb = false;
        try {
          dismissedWb = localStorage.getItem('ts_wb_seen_' + emailKey) === '1';
        } catch { /* ignore */ }
        setShowWelcomeBonusBanner(wbVal > 0 && !hasExistingAccount && !dismissedWb);

        // Process daily data (EXACT same as HTML)
        const entries = Object.entries(dailyMap);
        if (entries.length) {
          // Sort desc by date key (latest upar) - same as HTML
          entries.sort((a, b) => (a[0] < b[0] ? 1 : -1));
          
          // Maximum 90 entries (same as HTML)
          const list = entries.slice(0, 90);
          setDailyData(list);

          // Yesterday earning (2nd entry agar hai) - same as HTML
          if (list.length > 1) {
            setYesterdayEarning(list[1][1].earning || 0);
          } else {
            setYesterdayEarning(0);
          }
        } else {
          setDailyData([]);
          setYesterdayEarning(0);
        }

        console.log('✅ Dashboard data loaded from RTDB');
        setLoading(false);
      } catch (err) {
        console.error('Dashboard load error:', err);
        setError('Dashboard load nahi ho paya — thodi der baad dobara try karo.');
        setProfileChecked(true);
        setLoading(false);
      }
    };

    loadDashboardData();
  }, [user]);

  // Live /t/ clicks only (filter bot short links) — not /x or /v
  useEffect(() => {
    if (!user?.email) return undefined;
    const emailKey = emailToKey(user.email);
    const clicksRef = ref(db, `users/${emailKey}/filterClicks`);
    let lastTotal = -1;
    const unsub = onValue(clicksRef, (snap) => {
      const v = snap.val() || {};
      const today = kolkataDaysAgo(0);
      const byDay = v.daily && typeof v.daily === 'object' ? v.daily : {};
      const total = Number(v.total) || 0;
      const daily = Number(byDay[today]) || 0;
      setFilterClicks({
        total,
        daily,
        updatedAt: Number(v.updatedAt) || 0,
        byDay,
      });
      if (lastTotal >= 0 && total > lastTotal) {
        setFilterClickPulse(true);
        window.setTimeout(() => setFilterClickPulse(false), 900);
      }
      lastTotal = total;
    });
    return () => unsub();
  }, [user?.email]);

  // T-Player video views — /video/<id> page ke writers (playerAnalytics/videos)
  // se user ki APNI links ke views/clicks (owner = is emailKey ke saath likhi gayi).
  useEffect(() => {
    if (!user?.email) return undefined;
    const emailKey = emailToKey(user.email);
    const unsubscribe = onValue(ref(db, 'playerAnalytics/videos'), (snap) => {
      const data = snap.val() || {};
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
          if (!node.owners || !node.owners[emailKey]) continue; // sirf user ki link
          const views = Number(node.views) || 0;
          const clicks = Number(node.clicks) || 0;
          totalViews += views;
          totalClicks += clicks;
          perLink.push({ id, views: views, clicks: clicks });
          if (d === lastDay) {
            users += Object.keys(node.viewedSessions || {}).length;
          }
        }
      }
      perLink.sort((a, b) => b.views - a.views);
      const todayNode = data[lastDay] || {};
      let tv = 0; let tc = 0;
      for (const id in todayNode) {
        const node = todayNode[id] || {};
        if (node.owners && node.owners[emailKey]) {
          tv += Number(node.views) || 0;
          tc += Number(node.clicks) || 0;
        }
      }
      setVideoViews({
        totalViews: totalViews,
        totalClicks: totalClicks,
        todayViews: tv,
        todayClicks: tc,
        users: users,
        links: perLink,
        updatedAt: Date.now(),
      });
    });
    return () => unsubscribe();
  }, [user?.email]);

  useEffect(() => {
    if (!user?.email) return undefined;
    const emailKey = emailToKey(user.email);
    const days = COUNTRY_RANGES.find((item) => item.id === countryRange)?.days || 1;
    let stop = false;
    setCountriesLoading(true);
    (async () => {
      try {
        const dates = Array.from({ length: days }, (_, index) => kolkataDaysAgo(index));
        const snaps = await Promise.all(
          dates.map((day) => get(ref(db, `realtimeTraffic/days/${day}/emails/${emailKey}/byCountry`))),
        );
        const totals = new Map();
        snaps.forEach((snap) => {
          const node = snap.val();
          if (!node || typeof node !== 'object') return;
          Object.entries(node).forEach(([code, row]) => {
            if (!row || typeof row !== 'object') return;
            const hits = Number(row.hits) || 0;
            if (!hits) return;
            const current = totals.get(code) || { code, name: row.country || row.name || code, hits: 0 };
            current.hits += hits;
            current.name = row.country || row.name || current.name;
            totals.set(code, current);
          });
        });
        const sum = Array.from(totals.values()).reduce((total, row) => total + row.hits, 0);
        const ranked = Array.from(totals.values())
          .sort((a, b) => b.hits - a.hits)
          .slice(0, 7)
          .map((row) => ({
            code: row.code,
            name: row.name,
            pct: sum ? Math.round((row.hits / sum) * 1000) / 10 : 0,
          }));
        if (!stop) setTopCountries(ranked);
      } catch (err) {
        console.error('Country share load error:', err);
        if (!stop) setTopCountries([]);
      } finally {
        if (!stop) setCountriesLoading(false);
      }
    })();
    return () => {
      stop = true;
    };
  }, [user, countryRange]);

  // Listen to /x/ Route Control mode for current user — if 'original', show Monetization Paused popup
  useEffect(() => {
    if (!user?.email) {
      setMonetizationPaused(false);
      return undefined;
    }
    const emailKey = emailToKey(user.email);
    let mailMode = null;
    let defaultMode = 'short';

    const syncPaused = () => {
      const effective = String(mailMode || defaultMode || 'short').trim().toLowerCase();
      const paused = effective === 'original';
      setMonetizationPaused((prev) => {
        if (!prev && paused) {
          setPausedPopupDismissed(false);
        }
        return paused;
      });
    };

    const unsubMail = onValue(
      ref(db, `xRouteConfig/mails/${emailKey}`),
      (snap) => {
        const val = snap.val();
        mailMode = val && val.mode ? String(val.mode).trim().toLowerCase() : null;
        syncPaused();
      },
      () => {
        mailMode = null;
        syncPaused();
      },
    );

    const unsubDef = onValue(
      ref(db, 'xRouteConfig/defaultMode'),
      (snap) => {
        const val = snap.val();
        defaultMode = val ? String(val).trim().toLowerCase() : 'short';
        syncPaused();
      },
      () => {
        defaultMode = 'short';
        syncPaused();
      },
    );

    return () => {
      unsubMail();
      unsubDef();
    };
  }, [user?.email]);

  const dismissWelcomeBanner = useCallback(async () => {
    setShowWelcomeBonusBanner(false);
    if (!user?.email) return;
    const emailKey = emailToKey(user.email);
    try {
      localStorage.setItem('ts_wb_seen_' + emailKey, '1');
    } catch { /* ignore */ }
    try {
      await update(ref(db, `users/${emailKey}/profile`), { welcomeBonusSeen: true });
    } catch { /* ignore */ }
  }, [user?.email]);

  const saveTplayerName = useCallback(async (e) => {
    e?.preventDefault();
    if (!user?.email) return;
    const clean = String(tplayerNameInput || '').trim().slice(0, 40);
    setTplayerNameSaving(true);
    setTplayerNameMsg('');
    try {
      const emailKey = emailToKey(user.email);
      await update(ref(db, `users/${emailKey}/profile`), {
        tplayerName: clean,
      });
      setTplayerNameMsg(
        clean
          ? `Saved! App me ab "${clean}" dikhega.`
          : 'Cleared! App me ab default User number dikhega.',
      );
      setTimeout(() => setTplayerNameMsg(''), 3500);
    } catch {
      setTplayerNameMsg('Save fail ho gaya — dobara try karo.');
    } finally {
      setTplayerNameSaving(false);
    }
  }, [user?.email, tplayerNameInput]);

  const needsTelegram = profileChecked && !telegramUsername;


  const handleSaveTelegram = useCallback(
    async (username) => {
      if (!user?.email) throw new Error('Login required');
      const emailKey = emailToKey(user.email);
      const now = Date.now();
      await update(ref(db, `users/${emailKey}/profile`), {
        telegramUsername: username,
        telegramUsernameAt: now,
      });
      setTelegramUsername(username);
    },
    [user],
  );

  // Last 90 days: earning rows + live /t/ clicks by date
  const dailyPerformanceRows = useMemo(() => {
    const map = new Map();
    dailyData.forEach(([dateKey, obj]) => {
      map.set(dateKey, {
        dateKey,
        impressions: Number(obj?.impressions) || 0,
        cpm: Number(obj?.cpm) || 0,
        earning: Number(obj?.earning) || 0,
        clicks: 0,
      });
    });
    Object.entries(filterClicks.byDay || {}).forEach(([dateKey, n]) => {
      const clicks = Number(n) || 0;
      if (!clicks || !dateKey) return;
      const prev = map.get(dateKey) || {
        dateKey,
        impressions: 0,
        cpm: 0,
        earning: 0,
        clicks: 0,
      };
      prev.clicks = clicks;
      map.set(dateKey, prev);
    });
    return Array.from(map.values())
      .sort((a, b) => (a.dateKey < b.dateKey ? 1 : -1))
      .slice(0, 90);
  }, [dailyData, filterClicks.byDay]);

  const chartDataLast10 = useMemo(() => {
    if (!dailyData.length) return [];
    const last10 = dailyData.slice(0, 10).reverse();
    return last10.map(([dateKey, obj]) => {
      const full = formatDateLabel(dateKey);
      const parts = full.split(' ');
      const label = parts.length >= 2 ? `${parts[0]} ${parts[1]}` : full;
      const clicks = Number(filterClicks.byDay?.[dateKey]) || 0;
      return {
        date: label,
        dateKey,
        earning: parseFloat(obj.earning || 0),
        impressions: parseFloat(obj.impressions || 0) / 1000,
        clicks,
      };
    });
  }, [dailyData, filterClicks.byDay]);

  const chartStats10 = useMemo(() => {
    if (!chartDataLast10.length) return { peakEarning: 0, peakViews: 0, total10Earning: 0, avgCpm: 0 };
    let peakE = 0;
    let peakV = 0;
    let totE = 0;
    let totViews = 0;
    chartDataLast10.forEach(item => {
      if (item.earning > peakE) peakE = item.earning;
      if (item.impressions > peakV) peakV = item.impressions;
      totE += item.earning;
      totViews += item.impressions * 1000;
    });
    return {
      peakEarning: peakE,
      peakViews: peakV * 1000,
      total10Earning: totE,
      avgCpm: totViews ? totE / totViews * 1000 : 0,
    };
  }, [chartDataLast10]);

  const trend = useMemo(() => {
    const today = chartDataLast10[chartDataLast10.length - 1]?.earning || 0;
    const yest = chartDataLast10[chartDataLast10.length - 2]?.earning || 0;
    if (today === 0 && yest === 0) return { dir: 'flat', pct: 0 };
    if (yest === 0) return { dir: 'new', pct: 0 };
    const p = Math.round((today - yest) / yest * 100);
    return { dir: p >= 0 ? 'up' : 'down', pct: Math.abs(p) };
  }, [chartDataLast10]);

  const heatDays = useMemo(() => {
    const byKey = new Map(dailyData.map(([k, o]) => [k, o]));
    return Array.from({ length: 10 }, (_, i) => {
      const dateKey = kolkataDaysAgo(9 - i);
      const obj = byKey.get(dateKey) || {};
      const earning = Number(obj.earning) || 0;
      const impressions = Number(obj.impressions) || 0;
      return {
        dateKey,
        active: i === 9 || earning > 0 || impressions > 0,
        earning,
        impressions,
        clicks: Number(filterClicks.byDay?.[dateKey]) || 0,
        label: dateKey.slice(8, 10),
      };
    });
  }, [dailyData, filterClicks.byDay]);

  const heatMax = useMemo(() => Math.max(...heatDays.map((d) => d.earning), 0), [heatDays]);
  const activeMetric = CHART_METRIC_MAP[chartMetric] || CHART_METRIC_MAP.earning;

  const streak = useMemo(() => {
    let count = 0;
    for (let i = 0; i < 90; i++) {
      const key = kolkataDaysAgo(i);
      const obj = dailyData.find(([k]) => k === key)?.[1] || {};
      if ((Number(obj.earning) || 0) > 0 || (Number(obj.impressions) || 0) > 0) count++;
      else if (i === 0) continue;
      else break;
    }
    return count;
  }, [dailyData]);

  const dailyEarningAnimated = useCountUp(Number(stats.dailyEarning) || 0);

  if (loading) {
    return <LoadingSpinner message="Loading dashboard..." />;
  }

  return (
    <>
      <DashboardGateModals
        needsTelegram={needsTelegram}
        telegramUsername={telegramUsername}
        onSaveTelegram={handleSaveTelegram}
        showMonetizationPaused={monetizationPaused && !pausedPopupDismissed}
        onDismissMonetizationPaused={() => setPausedPopupDismissed(true)}
      />
      <Layout activeNav="dashboard">
        <div className={`${styles.mainInner} pageEnter${needsTelegram ? ` ${styles.mainBlocked}` : ''}`}>
        <div className={styles.pageTitle}>
          <div>
            <p className={styles.pageEyebrow}>Overview</p>
            <h1>Dashboard</h1>
            <p>Live stats, routing, aur earning — ek clean view.</p>
          </div>
        </div>

        {monetizationPaused && (
          <aside className={styles.pausedNotice} role="alert">
            <div className={styles.pausedNoticeHead}>
              <span aria-hidden>⚠️</span>
              <strong>Monetization Paused</strong>
            </div>
            <p>
              तुम्हारा monetization pause हुआ है। अभी traffic direct original link पर भेजा जा रहा है।
              अधिक जानकारी के लिए Telegram पर{' '}
              <a href="https://t.me/tshortner_team" target="_blank" rel="noopener noreferrer">
                @tshortner_team
              </a>{' '}
              से connect करें।
            </p>
          </aside>
        )}

        <aside className={styles.siteNotice} role="status">
          <div className={styles.siteNoticeHead}>
            <span className={styles.siteNoticeDot} aria-hidden />
            <strong>Panel live</strong>
          </div>
          <p>
            Pehla short link <Link to="/links">Links</Link> se banao, traffic share karo —
            earning yahan dikhegi. Withdraw <Link to="/wallet">Wallet</Link> se ($10 min).
          </p>
        </aside>

        <section className={styles.tplayerNameCard} aria-labelledby="tplayer-name-heading">
          <div className={styles.tplayerNameHead}>
            <div>
              <h2 id="tplayer-name-heading">📱 T-Player Profile Name</h2>
              <p>
                App ke <code>/link/</code> profile par aapka naam yahan se dikhega. Khali rakhne par default{' '}
                <strong>User 1, User 2...</strong> dikhta hai (aapka email kabhi show nahi hota).
              </p>
            </div>
          </div>
          <form onSubmit={saveTplayerName} className={styles.tplayerNameForm}>
            <input
              type="text"
              maxLength={40}
              placeholder="Apna T-Player display name likho (e.g. Movie Hub)"
              value={tplayerNameInput}
              onChange={(e) => setTplayerNameInput(e.target.value)}
              disabled={tplayerNameSaving}
            />
            <button type="submit" disabled={tplayerNameSaving}>
              {tplayerNameSaving ? 'Saving…' : 'Save Name'}
            </button>
          </form>
          {tplayerNameMsg ? <p className={styles.tplayerNameMsg}>{tplayerNameMsg}</p> : null}
        </section>

        {showWelcomeBonusBanner && welcomeBonus > 0 && (
          <div className={styles.welcomeBanner}>
            <div className={styles.welcomeBannerCoin}>
              <span>${welcomeBonus}</span>
            </div>
            <div style={{ flex: 1 }}>
              <strong>Aapka Welcome Bonus credit ho gaya! 🎉</strong>
              <p>$ {formatMoney(welcomeBonus)} free me aapke wallet me add kar diya gaya hai. Short links share karke aur earning badhao.</p>
            </div>
            <button
              type="button"
              className={styles.welcomeCloseBtn}
              onClick={dismissWelcomeBanner}
              aria-label="Close bonus notice"
              title="Close"
            >
              ✕
            </button>
          </div>
        )}

        {error && <div className={styles.error}>{error}</div>}

        {/* /t/ clicks — filter bot only (live) */}
        <section
          className={`${styles.tClicksCard}${filterClickPulse ? ` ${styles.tClicksPulse}` : ''}`}
          aria-labelledby="t-clicks-heading"
        >
          <div className={styles.tClicksHead}>
            <div>
              <p className={styles.planEyebrow}>Live traffic</p>
              <h2 id="t-clicks-heading">Short link clicks</h2>
              <p className={styles.tClicksLead}>
                Aapke short links par aaye clicks — live update hote rehte hain.
              </p>
            </div>
            <span className={styles.tClicksLive} aria-live="polite">
              <span className={styles.tClicksLiveDot} aria-hidden />
              Live
            </span>
          </div>
          <div className={styles.tClicksGrid}>
            <div className={styles.tClicksStat}>
              <span className={styles.tClicksLabel}>Today</span>
              <strong className={styles.tClicksValue}>{formatNumber(filterClicks.daily)}</strong>
              <span className={styles.tClicksSub}>Clicks today (IST)</span>
            </div>
            <div className={styles.tClicksStat}>
              <span className={styles.tClicksLabel}>All time</span>
              <strong className={styles.tClicksValue}>{formatNumber(filterClicks.total)}</strong>
              <span className={styles.tClicksSub}>Clicks since start</span>
            </div>
          </div>
          <p className={styles.tClicksFoot}>
            Date-wise clicks neeche <strong>Daily Performance (90 days)</strong> table me live
            update hote rehte hain.
          </p>
        </section>

        {/* T-Player video views — aapki links ke /video/<id> page views + app clicks */}
        <section className={`${styles.tClicksCard} ${styles.videoViewsCard}`} aria-labelledby="v-views-heading">
          <div className={styles.tClicksHead}>
            <div>
              <p className={styles.planEyebrow}>T-Player</p>
              <h2 id="v-views-heading">Video views</h2>
              <p className={styles.tClicksLead}>
                Aapki links par T-Player (/video/) se aaye views aur app clicks — live update hote rehte hain.
              </p>
            </div>
            <span className={styles.tClicksLive} aria-live="polite">
              <span className={styles.tClicksLiveDot} aria-hidden />
              Live
            </span>
          </div>
          <div className={styles.tClicksGrid}>
            <div className={styles.tClicksStat}>
              <span className={styles.tClicksLabel}>Today</span>
              <strong className={styles.tClicksValue}>{formatNumber(videoViews.todayViews)}</strong>
              <span className={styles.tClicksSub}>Views today · {formatNumber(videoViews.todayClicks)} clicks</span>
            </div>
            <div className={styles.tClicksStat}>
              <span className={styles.tClicksLabel}>All time</span>
              <strong className={styles.tClicksValue}>{formatNumber(videoViews.totalViews)}</strong>
              <span className={styles.tClicksSub}>{formatNumber(videoViews.totalClicks)} app clicks · {formatNumber(videoViews.users)} users aaj</span>
            </div>
          </div>
          {videoViews.links.length ? (
            <div className={styles.vvLinksList}>
              {videoViews.links.slice(0, 6).map((l) => (
                <div key={l.id} className={styles.vvLinkRow}>
                  <code className={styles.vvLinkId}>/{l.id}</code>
                  <span className={styles.vvLinkMeta}>👁 {formatNumber(l.views)} · ⚡ {formatNumber(l.clicks)}</span>
                </div>
              ))}
              {videoViews.links.length > 6 ? (
                <p className={styles.vvMore}>+ {videoViews.links.length - 6} aur links</p>
              ) : null}
            </div>
          ) : (
            <p className={styles.tClicksFoot}>
              Abhi aapki koi link par T-Player view nahi aaya. Koi video link share karega to yahan live dikhega.
            </p>
          )}
        </section>

        {/* HERO EARNING CARD — premium centerpiece */}
        <section className={styles.heroCard}>
          <div className={styles.heroGlow} aria-hidden />
          <div className={styles.heroTop}>
            <div>
              <div className={styles.heroEarning}>
                <span className={styles.heroCurrency}>$</span>
                <span className={styles.heroAmount}>{dailyEarningAnimated.toFixed(2)}</span>
                <span className={styles.heroUnit}>today</span>
              </div>
              <div className={styles.heroTrend}>
                <span className={trend.dir === 'down' ? styles.trendDown : styles.trendUp}>
                  {trend.dir === 'up' && `▲ ${trend.pct}%`}
                  {trend.dir === 'down' && `▼ ${trend.pct}%`}
                  {trend.dir === 'new' && 'Naya din ✦'}
                  {trend.dir === 'flat' && '● steady'}
                </span>
                <span className={styles.heroTrendLabel}>vs kal · $ {formatMoney(yesterdayEarning)}</span>
              </div>
            </div>

            <div className={styles.heroSide}>
              <div className={styles.streakBox}>
                <span className={styles.streakFlame} aria-hidden>
                  {streak > 0 ? '🔥' : '○'}
                </span>
                <div>
                  <strong>{streak > 0 ? `${streak} din` : 'Abhi nahi'}</strong>
                  <span className={styles.streakSub}>earning streak</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* TOP STATS (6 CARDS) */}
        <section className={`${styles.statsGrid} ${styles.statsEnter}`}>
          {/* Daily Earning */}
          <div className={`${styles.card} ${styles.highlightCard}`}>
            <div className={styles.highlightBg}></div>
            <div className={styles.highlightInner}>
              <div className={styles.statLabel}>
                <span>Daily Earning</span>
                <span className={`${styles.badge} ${styles.badgeGreen}`}>Today</span>
              </div>
              <div className={styles.statValue}>$ {formatMoney(stats.dailyEarning)}</div>
              <div className={styles.statSub}>Yesterday: $ {formatMoney(yesterdayEarning)}</div>
              <div className={styles.hint}>Aaj ka total earning (00:00 se abhi tak), USD me.</div>
            </div>
          </div>

          {/* Daily CPM */}
          <div className={styles.card}>
            <div className={styles.statLabel}>
              <span>Daily CPM</span>
            </div>
            <div className={styles.statValue}>$ {formatMoney(stats.dailyCPM)}</div>
            <div className={styles.statSub}>Aaj ka average CPM per 1000 impressions.</div>
          </div>

          {/* Total Earning */}
          <div className={styles.card}>
            <div className={styles.statLabel}>
              <span>Total Earning</span>
            </div>
            <div className={styles.statValue}>$ {formatMoney(stats.totalEarning)}</div>
            <div className={styles.statSub}>Panel start hone se ab tak ka total (lifetime).</div>
          </div>

          {/* Total Impressions */}
          <div className={styles.card}>
            <div className={styles.statLabel}>
              <span>Total Impressions</span>
            </div>
            <div className={styles.statValue}>{formatNumber(stats.totalImpressions)}</div>
            <div className={styles.statSub}>Sabhi links ka lifetime view count.</div>
          </div>

          {/* Overall CPM */}
          <div className={styles.card}>
            <div className={styles.statLabel}>
              <span>Overall CPM</span>
            </div>
            <div className={styles.statValue}>$ {formatMoney(stats.overallCPM)}</div>
            <div className={styles.statSub}>Total earning / total impressions × 1000 (approx).</div>
          </div>

          {/* Withdrawn Amount */}
          <div className={styles.card}>
            <div className={styles.statLabel}>
              <span>Withdrawn Amount</span>
            </div>
            <div className={styles.statValue}>$ {formatMoney(stats.withdrawnAmount)}</div>
            <div className={styles.statSub}>Jo paisa already aapke account me ja chuka hai.</div>
          </div>
        </section>

        <section className={styles.countryCard}>
          <div className={styles.sectionTitle}>
            <div>
              <h2>Top countries</h2>
              <span>Sabse zyada traffic wale 7 desh. Sirf share %.</span>
            </div>
            <div className={styles.countryRanges} role="tablist">
              {COUNTRY_RANGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={countryRange === item.id ? styles.countryRangeActive : styles.countryRange}
                  onClick={() => setCountryRange(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          {countriesLoading ? <p className={styles.countryEmpty}>Load ho raha hai...</p> : null}
          {!countriesLoading && !topCountries.length ? (
            <p className={styles.countryEmpty}>Is period mein abhi country traffic nahi hai.</p>
          ) : null}
          {!countriesLoading && topCountries.length ? (
            <ol className={styles.countryList}>
              {topCountries.map((row, index) => (
                <li key={row.code}>
                  <span className={styles.countryRank}>{index + 1}</span>
                  <span className={styles.countryName}>{row.name}</span>
                  <span className={styles.countryTrack}>
                    <span style={{ width: `${Math.min(100, row.pct)}%` }} />
                  </span>
                  <strong>{row.pct}%</strong>
                </li>
              ))}
            </ol>
          ) : null}
        </section>

        {/* CHART SECTION - Last 10 Days (or guided placeholder when empty) */}
        <section className={styles.chartSection}>
          <div className={styles.card}>
            <div className={styles.sectionTitle}>
              <div>
                <h2>Performance Analytics (Last 10 Days)</h2>
                <span>
                  {dailyData.length > 0
                    ? 'Daily earnings, views aur clicks — ek glance me.'
                    : 'Yahan aapke last 10 din ka chart live hoga jab traffic start hoga.'}
                </span>
              </div>
              <div className={styles.chartTitleTools}>
                <div className={styles.chartTabs} role="tablist">
                  {CHART_METRICS.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      role="tab"
                      aria-selected={chartMetric === m.key}
                      className={chartMetric === m.key ? `${styles.chartTab} ${styles.chartTabActive}` : styles.chartTab}
                      style={chartMetric === m.key ? { color: m.color, borderColor: `${m.color}55` } : undefined}
                      onClick={() => switchChartMetric(m.key)}
                    >
                      {m.tag} {m.name}
                    </button>
                  ))}
                </div>
                {dailyData.length > 0 ? (
                  <span className={styles.badgeGreen}>Live</span>
                ) : (
                  <span className={styles.badge}>Waiting</span>
                )}
              </div>
            </div>

            <div className={styles.chartHeaderStats}>
              <div className={styles.statPill}>
                <span className={styles.statPillLabel}>Peak Earning Day</span>
                <span className={`${styles.statPillVal} ${styles.greenVal}`}>
                  ${formatMoney(chartStats10.peakEarning)}
                </span>
              </div>
              <div className={styles.statPill}>
                <span className={styles.statPillLabel}>Peak Views</span>
                <span className={`${styles.statPillVal} ${styles.blueVal}`}>
                  {formatNumber(chartStats10.peakViews)}
                </span>
              </div>
              <div className={styles.statPill}>
                <span className={styles.statPillLabel}>10-Day Avg CPM</span>
                <span className={`${styles.statPillVal} ${styles.amberVal}`}>
                  ${formatMoney(chartStats10.avgCpm)}
                </span>
              </div>
              <div className={styles.statPill}>
                <span className={styles.statPillLabel}>Momentum (Aaj vs Kal)</span>
                <span className={`${styles.statPillVal} ${trend.dir === 'down' ? styles.redVal : styles.greenVal}`}>
                  {trend.dir === 'up'
                    ? `▲ ${trend.pct}%`
                    : trend.dir === 'down'
                      ? `▼ ${trend.pct}%`
                      : trend.dir === 'new'
                        ? 'Naya din ✦'
                        : '—'}
                </span>
              </div>
            </div>

            <div className={styles.heatStrip}>
              <div className={styles.heatCells}>
                {heatDays.map((d, i) => (
                  <div
                    key={d.dateKey}
                    className={i === 9 ? `${styles.heatDay} ${styles.heatDayToday}` : styles.heatDay}
                    title={`${d.dateKey} · $${formatMoney(d.earning)} · ${formatNumber(d.impressions)} views`}
                  >
                    <div
                      className={styles.heatCell}
                      style={{ backgroundColor: HEAT_COLORS[heatLevel(d, heatMax)] }}
                    />
                    <span className={styles.heatLabel}>{d.label}</span>
                  </div>
                ))}
              </div>
              <div className={styles.heatLegend} aria-hidden>
                <span>Low</span>
                {HEAT_COLORS.map((c, i) => (
                  <span key={i} className={styles.heatLegendSwatch} style={{ backgroundColor: c }} />
                ))}
                <span>High</span>
              </div>
            </div>

            {dailyData.length > 0 ? (
              <>
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer
                    width="100%"
                    height={isMobile ? 300 : 340}
                    minHeight={isMobile ? 300 : 340}
                  >
                    <ComposedChart
                      data={chartDataLast10}
                      margin={{ top: 20, right: 24, left: 0, bottom: isMobile ? 24 : 16 }}
                    >
                      <defs>
                        <linearGradient id="chartMetricGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={activeMetric.color} stopOpacity={0.4} />
                          <stop offset="60%" stopColor={activeMetric.color} stopOpacity={0.1} />
                          <stop offset="100%" stopColor={activeMetric.color} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="4 4"
                        stroke="var(--border-soft)"
                        opacity={0.18}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        stroke="var(--text-soft)"
                        tick={{
                          fontSize: isMobile ? 10 : 12,
                          fill: 'var(--text-soft)',
                          fontWeight: 600,
                        }}
                        axisLine={{ stroke: 'var(--border-soft)', opacity: 0.4 }}
                        tickLine={false}
                        interval={0}
                        tickMargin={10}
                      />
                      <YAxis
                        stroke={activeMetric.color}
                        tick={{
                          fontSize: isMobile ? 10 : 11,
                          fill: activeMetric.color,
                          fontWeight: 600,
                        }}
                        width={52}
                        axisLine={false}
                        tickLine={false}
                        domain={[0, 'auto']}
                        tickFormatter={activeMetric.yTick}
                        allowDecimals={chartMetric !== 'clicks'}
                      />
                      <Tooltip
                        content={<CustomChartTooltip metric={chartMetric} />}
                        cursor={{
                          stroke: activeMetric.color,
                          strokeWidth: 1.5,
                          strokeDasharray: '4 4',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey={chartMetric}
                        fill="url(#chartMetricGradient)"
                        stroke={activeMetric.color}
                        strokeWidth={3}
                        isAnimationActive={chartIntro || metricAnim}
                        animationDuration={500}
                        dot={{ r: 4, fill: activeMetric.color, stroke: '#ffffff', strokeWidth: 1.5 }}
                        activeDot={{ r: 7, fill: activeMetric.color, stroke: '#ffffff', strokeWidth: 3 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                <p className={styles.note}>
                  {activeMetric.tag} {activeMetric.name} — last 10 din ka daily trend. Neeche heat strip me
                  har din ki activity density dikhti hai (deep green = zyada earning).
                </p>
              </>
            ) : (
              <div className={styles.chartEmpty}>
                <div className={styles.chartEmptyGlow} aria-hidden />
                <div className={styles.chartEmptyInner}>
                  <p className={styles.chartEmptyTitle}>Analytics ready — waiting for traffic</p>
                  <p className={styles.chartEmptyText}>
                    Short link banao, share karo. Impressions aate hi yahan 10-day chart live ho
                    jayega.
                  </p>
                  <ol className={styles.guideSteps}>
                    <li>
                      <Link to="/links">Links</Link> par jaake web / Telegram short link banao
                    </li>
                    <li>Link ko apne audience ke saath share karo</li>
                    <li>Views + earning yahan auto update honge</li>
                  </ol>
                  <div className={styles.chartEmptyActions}>
                    <Link to="/links" className={styles.primaryCta}>
                      Create first link
                    </Link>
                    <Link to="/support/manage" className={styles.secondaryCta}>
                      Support / Telegram
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* DAILY BREAKDOWN */}
        <section>
          <div className={styles.card}>
            <div className={styles.sectionTitle}>
              <div>
                <h2>Daily Performance (Last 90 Days)</h2>
                <span>
                  Date-wise impressions, CPM, earning aur clicks.
                </span>
              </div>
              <span className={styles.badge}>Timezone: IST · Currency: USD</span>
            </div>

            <div className={styles.tableWrapper}>
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Clicks</th>
                    <th>Impressions</th>
                    <th>Daily CPM ($)</th>
                    <th>Daily Earning ($)</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyPerformanceRows.length === 0 ? (
                    <tr>
                      <td colSpan="5" className={styles.emptyTableCell}>
                        <div className={styles.guidedEmpty}>
                          <p className={styles.guidedEmptyTitle}>Abhi koi daily row nahi</p>
                          <p className={styles.guidedEmptyText}>
                            Clicks ya impressions aate hi date-wise yahan list hogi.
                          </p>
                          <div className={styles.guideMini}>
                            <span>1. Create link</span>
                            <span>2. Share</span>
                            <span>3. Earn</span>
                          </div>
                          <Link to="/links" className={styles.primaryCta}>
                            Go to Links
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    dailyPerformanceRows.map((row) => (
                      <tr key={row.dateKey}>
                        <td>{formatDateLabel(row.dateKey)}</td>
                        <td className={row.clicks > 0 ? styles.textGreen : ''}>
                          {formatNumber(row.clicks)}
                        </td>
                        <td>{formatNumber(row.impressions)}</td>
                        <td>{formatMoney(row.cpm)}</td>
                        <td className={row.earning > 0 ? styles.textGreen : ''}>
                          {formatMoney(row.earning)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <p className={styles.note}>
              {dailyPerformanceRows.length > 0
                ? `Last ${dailyPerformanceRows.length} days · clicks live update.`
                : error
                  ? error
                  : 'Create link → share → earn. Stats auto fill honge.'}
            </p>

            {/* Options Below Table */}
            <div className={styles.tableOptions}>
              <button 
                className={styles.optionBtn}
                onClick={() => {
                  const csv = [
                    ['Date', 'Clicks', 'Impressions', 'Daily CPM ($)', 'Daily Earning ($)'],
                    ...dailyPerformanceRows.map((row) => [
                      formatDateLabel(row.dateKey),
                      row.clicks,
                      row.impressions,
                      row.cpm,
                      row.earning,
                    ]),
                  ].map(row => row.join(',')).join('\n');
                  
                  const blob = new Blob([csv], { type: 'text/csv' });
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `dashboard-data-${new Date().toISOString().split('T')[0]}.csv`;
                  a.click();
                  window.URL.revokeObjectURL(url);
                }}
                disabled={dailyPerformanceRows.length === 0}
              >
                📥 Export CSV
              </button>
              <button 
                className={styles.optionBtn}
                onClick={async () => {
                  setCopyFeedback('');
                  try {
                    const text = dailyPerformanceRows.map((row) =>
                      `${formatDateLabel(row.dateKey)} | Clicks: ${formatNumber(row.clicks)} | Impressions: ${formatNumber(row.impressions)} | CPM: $${formatMoney(row.cpm)} | Earning: $${formatMoney(row.earning)}`
                    ).join('\n');
                    await navigator.clipboard.writeText(text);
                    setCopyFeedback('Copied!');
                    setTimeout(() => setCopyFeedback(''), 2000);
                  } catch (e) {
                    setCopyFeedback('Copy failed');
                    setTimeout(() => setCopyFeedback(''), 3000);
                  }
                }}
                disabled={dailyPerformanceRows.length === 0}
              >
                📋 Copy Data{copyFeedback ? ` — ${copyFeedback}` : ''}
              </button>
              <button 
                className={styles.optionBtn}
                onClick={() => window.print()}
              >
                🖨️ Print
              </button>
            </div>
          </div>
        </section>

        {/* Navigation Links - Separate Box */}
        <section>
          <div className={styles.card}>
            <div className={styles.sectionTitle}>
              <div>
                <h2>Quick Navigation</h2>
                <span>Fast access to all dashboard sections.</span>
              </div>
            </div>

            <div className={styles.navLinksGrid}>
              <Link to="/links" className={styles.navLinkBtn}>
                <span className={styles.navLinkIcon}>🔗</span>
                <span className={styles.navLinkText}>Links</span>
              </Link>
              <Link to="/wallet" className={styles.navLinkBtn}>
                <span className={styles.navLinkIcon}>💰</span>
                <span className={styles.navLinkText}>Wallet</span>
              </Link>
              <Link to="/profile/manage" className={styles.navLinkBtn}>
                <span className={styles.navLinkIcon}>👤</span>
                <span className={styles.navLinkText}>Profile</span>
              </Link>
              <Link to="/support/manage" className={styles.navLinkBtn}>
                <span className={styles.navLinkIcon}>💬</span>
                <span className={styles.navLinkText}>Support</span>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </Layout>
    </>
  );
}

export default Dashboard;
