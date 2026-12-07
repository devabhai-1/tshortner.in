import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import styles from './Auth.module.css';

const STRENGTH_LABELS = ['Weak', 'OK', 'Strong', 'Solid'];
const STRENGTH_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#10b981'];

function passwordScore(pw) {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) || /[^\w\s]/.test(pw)) score++;
  return Math.min(score, 3);
}

function Signup() {
  const { user, signup, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const refCode = (searchParams.get('ref') || '').toUpperCase();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/dashboard');
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!acceptedTerms) {
      setError('Please accept Privacy Policy aur Terms & Conditions.');
      return;
    }

    if (password !== confirm) {
      setError('Password & Confirm Password same hone chahiye.');
      return;
    }

    setLoading(true);

    try {
      // This will create auth user, update profile, and create RTDB node
      await signup(email.trim(), password, name.trim(), refCode);
      setSuccess('Account Successfully Created! Redirecting to Dashboard...');
      setTimeout(() => navigate('/dashboard'), 1500);
    } catch (err) {
      console.error('Signup error:', err);
      let errorMsg = 'Signup nahi ho paya — thodi der baad dobara try karo.';
      if (err.code === 'auth/email-already-in-use') {
        errorMsg = 'Ye email pehle se use ho rahi hai.';
      } else if (err.code === 'auth/weak-password') {
        errorMsg = 'Password kam se kam 6 characters ka hona chahiye.';
      } else if (err.code === 'auth/invalid-email') {
        errorMsg = 'Invalid email format.';
      }
      setError(errorMsg);
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError('');
    setSuccess('');
    setGoogleLoading(true);

    try {
      await googleLogin(refCode);
      setSuccess('Google Signup successful! Redirecting to Dashboard...');
      setTimeout(() => navigate('/dashboard'), 1500);
    } catch (err) {
      console.error('Google Signup error:', err);
      let msg = 'Google Signup failed.';
      if (err.code === 'auth/popup-closed-by-user') msg = 'Popup closed. Dobara try karein.';
      if (err.code === 'auth/cancelled-popup-request') msg = 'Popup cancelled. Dobara try karein.';
      setError(msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      {/* Navbar */}
      <header className={styles.authNavbar}>
        <div className={styles.authNavInner}>
          <Link to="/" className={styles.authNavBrand}>
            <div className={styles.authNavLogo}></div>
            <div>
              <div className={styles.authNavTitle}>TShortner</div>
              <div className={styles.authNavSub}>Smart URL & Earning Panel</div>
            </div>
          </Link>
          <nav className={styles.authNavLinks}>
            <Link to="/">Home</Link>
            <Link to="/login">Login</Link>
          </nav>
        </div>
      </header>

      <div className={styles.wrapper}>
        <div className={styles.card}>
          <div className={styles.bonusBanner}>
            <div className={styles.bonusBannerCoin} aria-hidden>$1</div>
            <div className={styles.bonusBannerText}>
              <strong>Welcome bonus — $1 free</strong>
              <span>Account bante hi aapke wallet me credit ho jayega.</span>
            </div>
          </div>

          <h1>Create Account</h1>
          <p className={styles.subtitle}>Apna naya Shortner account banao.</p>

          <form onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="name">Full Name</label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="password">Password</label>
              <div className={styles.passwordWrap}>
                <input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className={styles.passToggle}
                  onClick={() => setShowPass((s) => !s)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? '🙈' : '👁️'}
                </button>
              </div>
              {password ? (
                <div className={styles.strengthMeter} aria-hidden>
                  <div className={styles.strengthBars}>
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className={styles.strengthBar}
                        style={
                          i <= passwordScore(password)
                            ? { background: STRENGTH_COLORS[Math.max(0, passwordScore(password))] }
                            : undefined
                        }
                      />
                    ))}
                  </div>
                  <span className={styles.strengthLabel} style={{ color: STRENGTH_COLORS[Math.max(0, passwordScore(password))] }}>
                    {STRENGTH_LABELS[Math.max(0, passwordScore(password))]} password
                  </span>
                </div>
              ) : null}
            </div>

            <div className={styles.field}>
              <label htmlFor="confirm">Confirm Password</label>
              <div className={styles.passwordWrap}>
                <input
                  id="confirm"
                  type={showConfirm ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className={styles.passToggle}
                  onClick={() => setShowConfirm((s) => !s)}
                  aria-label={showConfirm ? 'Hide password' : 'Show password'}
                >
                  {showConfirm ? '🙈' : '👁️'}
                </button>
              </div>
              {confirm && password === confirm ? (
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--green)' }}>✓ Match</span>
              ) : null}
            </div>

            <div className={styles.checkboxField}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className={styles.checkbox}
                />
                <span className={styles.checkboxText}>
                  Main agree karta/karti hun{' '}
                  <Link to="/terms" target="_blank" className={styles.linkText}>
                    Terms & Conditions
                  </Link>
                  {' '}aur{' '}
                  <Link to="/privacy" target="_blank" className={styles.linkText}>
                    Privacy Policy
                  </Link>
                  {' '}se
                </span>
              </label>
            </div>

            <button type="submit" className={`${styles.btn} ${styles.btnGreen}`} disabled={loading || !acceptedTerms}>
              {loading ? 'Creating...' : 'Create Account'}
            </button>

            {error && <div className={`${styles.msg} ${styles.error}`}>{error}</div>}
            {success && <div className={`${styles.msg} ${styles.success}`}>{success}</div>}
          </form>

          <div className={styles.divider}>
            <span>Ya</span>
          </div>

          <button 
            type="button" 
            className={styles.googleBtn} 
            onClick={handleGoogleSignup}
            disabled={googleLoading || loading}
          >
            <svg className={styles.googleIcon} viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            {googleLoading ? 'Creating...' : 'Continue with Google'}
          </button>

          <p className={styles.bottomText}>
            Already account hai? <Link to="/login">Login</Link>
          </p>
        </div>

        {/* Instructions Section */}
        <div className={styles.instructionsCard}>
          <h2 className={styles.instructionsTitle}>Account Kaise Banega?</h2>
          <div className={styles.instructionsList}>
            <div className={styles.instructionItem}>
              <span className={styles.instructionIcon}>📝</span>
              <div>
                <h3>Form Bharein</h3>
                <p>Apna name, email, aur password dalein. Password confirm bhi karein aur Terms & Privacy Policy accept karein.</p>
              </div>
            </div>
            <div className={styles.instructionItem}>
              <span className={styles.instructionIcon}>🔐</span>
              <div>
                <h3>Google Account Se</h3>
                <p>"Continue with Google" button par click karein aur apne Google account se quick signup karein.</p>
              </div>
            </div>
            <div className={styles.instructionItem}>
              <span className={styles.instructionIcon}>✅</span>
              <div>
                <h3>Account Ready</h3>
                <p>Account banne ke baad automatically dashboard par redirect ho jayenge aur links create kar sakte hain.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Signup;
