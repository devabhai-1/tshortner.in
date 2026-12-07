import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase/config';
import { ref, get } from 'firebase/database';
import { emailToKey, getOrCreateReferralCode, formatMoney } from '../firebase/utils';
import styles from './Auth.module.css';
import rStyles from './Refrel.module.css';

function Refrel() {
  const { user, googleLogin, logout } = useAuth();
  const [code, setCode] = useState('');
  const [referrals, setReferrals] = useState(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadStats = useCallback(async (c) => {
    try {
      const snap = await get(ref(db, "referrals/" + c));
      if (!snap.exists()) { setReferrals([]); return; }
      const users = snap.val().users || {};
      const entries = Object.entries(users).map(([ek, v]) => ({
        ek,
        email: (v && v.email) || ek.replace(/,/g, "."),
        createdAt: (v && v.createdAt) || null,
      }));

      // Fetch each referred user's totalEarning (10% commission)
      const earningSnaps = await Promise.all(entries.map((e) =>
        get(ref(db, "users/" + e.ek + "/dashboard/totalEarning"))
      ));
      setReferrals(entries.map((e, i) => ({
        ...e,
        totalEarning: earningSnaps[i] ? Number(earningSnaps[i].val()) || 0 : 0,
      })));
    } catch {
      setReferrals([]);
    }
  }, []);

  useEffect(() => {
    if (!user) { setCode(''); setReferrals(null); return; }
    (async () => {
      try {
        const c = await getOrCreateReferralCode(user);
        setCode(c);
        await loadStats(c);
      } catch { setCode(''); }
    })();
  }, [user, loadStats]);

  const referralLink = code ? `https://tshortner.in/signup?ref=${code}` : '';

  const copyLink = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const handleLogin = async () => {
    setLoading(true);
    try { await googleLogin(); }
    catch (err) { console.error('Refrel Google login failed:', err); }
    finally { setLoading(false); }
  };

  return (
    <div className={styles.container}>
      <header className={styles.authNavbar}>
        <div className={styles.authNavInner}>
          <Link to="/" className={styles.authNavBrand}>
            <div className={styles.authNavLogo}></div>
            <div>
              <div className={styles.authNavTitle}>TShortner</div>
              <div className={styles.authNavSub}>Smart URL & Earning Panel</div>
            </div>
          </Link>
        </div>
      </header>

      <div className={rStyles.dashWrapper}>
        <div className={styles.card}>
          {!user ? (
            <div className={rStyles.centerCol}>
              <h1>Referral Panel</h1>
              <p className={styles.subtitle}>
                Apna referral link banao aur share karo. Apna Google account se login karo.
              </p>
              <button
                type="button"
                className={styles.googleBtn}
                onClick={handleLogin}
                disabled={loading}
              >
                <svg className={styles.googleIcon} viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                {loading ? 'Login...' : 'Google Se Login'}
              </button>
            </div>
          ) : (
            <div>
              <div className={rStyles.dashHead}>
                <div>
                  <h1>Referral Dashboard</h1>
                  <p className={styles.subtitle}>
                    <span className={rStyles.emailText}>{user.email}</span>
                  </p>
                </div>
                <button type="button" className={rStyles.logoutBtn} onClick={() => logout()}>
                  Logout
                </button>
              </div>

              <div className={rStyles.statRow}>
                <div className={rStyles.statCard}>
                  <div className={rStyles.statValue}>
                    {referrals ? referrals.length : '—'}
                  </div>
                  <div className={rStyles.statLabel}>Total Referred Users</div>
                </div>
                <div className={rStyles.statCard}>
                  <div className={rStyles.statValue}>
                    ₹{formatMoney(referrals ? referrals.reduce((sum, u) => sum + u.totalEarning, 0) * 0.1 : 0)}
                  </div>
                  <div className={rStyles.statLabel}>Aapki 10% Kamai (Referral Commission)</div>
                </div>
                <div className={rStyles.statCard}>
                  <div className={rStyles.statValue}>{code || '...'}</div>
                  <div className={rStyles.statLabel}>Aapka Referral Code</div>
                </div>
              </div>

              <div className={rStyles.linkBox}>
                <div className={rStyles.linkLabel}>Aapka Referral Link</div>
                <div className={rStyles.linkRow}>
                  <input
                    readOnly
                    value={referralLink}
                    onFocus={(e) => e.target.select()}
                  />
                  <button type="button" className={rStyles.copyBtn} onClick={copyLink}>
                    {copied ? 'Copied ✓' : 'Copy'}
                  </button>
                </div>
                <p className={rStyles.hint}>
                  Is link se naya account banega to aapke naam par referral add ho jayega.
                </p>
              </div>

              <div className={rStyles.usersBlock}>
                <h3 className={rStyles.usersTitle}>Referred Users</h3>
                {referrals === null ? (
                  <p className={rStyles.hint}>Loading...</p>
                ) : referrals.length === 0 ? (
                  <p className={rStyles.hint}>Abhi tak koi user refer nahi hua.</p>
                ) : (
                  <ul className={rStyles.userList}>
                    {referrals.map((u) => (
                      <li key={u.email}>
                        <div className={rStyles.userInfo}>
                          <span>{u.email}</span>
                          {u.createdAt && (
                            <span className={rStyles.userDate}>
                              {new Date(u.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                        </div>
                        <div className={rStyles.userEarning}>
                          <span className={rStyles.earningLabel}>User ki 10% kamai aapko:</span>
                          <span className={rStyles.earningValue}>₹{formatMoney(u.totalEarning * 0.1)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Refrel;
