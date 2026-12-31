import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import styles from './Auth.module.css';

function Login() {
  const { user, login, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    const authErr = searchParams.get('auth_error');
    if (authErr) {
      setError(authErr);
      searchParams.delete('auth_error');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (user) {
      navigate('/dashboard');
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!email || !password) {
      setError('Email aur password required hai.');
      return;
    }

    setLoading(true);

    try {
      await login(email, password);
      setSuccess('Login successful! Redirect ho raha hai...');
      setTimeout(() => navigate('/dashboard'), 800);
    } catch (err) {
      console.error(err);
      let msg = 'Login failed. Email / password check karo.';
      if (err.code === 'auth/user-not-found') msg = 'Ye email registered nahi hai.';
      if (err.code === 'auth/wrong-password') msg = 'Galat password.';
      if (err.code === 'auth/too-many-requests') msg = 'Too many attempts, thodi der baad try karo.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setSuccess('');
    setGoogleLoading(true);

    try {
      await googleLogin();
      setSuccess('Google Login successful! Redirect ho raha hai...');
      setTimeout(() => navigate('/dashboard'), 800);
    } catch (err) {
      console.error(err);
      let msg = 'Google Login failed.';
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
            <Link to="/signup">Signup</Link>
          </nav>
        </div>
      </header>

      <div className={styles.wrapper}>
        <div className={styles.card}>
          <div className={styles.cardEmblem} aria-hidden>
            <span>T</span>
          </div>
          <h1>Login</h1>
          <p className={styles.subtitle}>Apne TShortner account me login karo.</p>

          <button
            type="button"
            className={styles.googleBtn}
            onClick={handleGoogleLogin}
            disabled={googleLoading || loading}
          >
            <svg className={styles.googleIcon} viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            {googleLoading ? 'Signing in...' : 'Continue with Google'}
          </button>

          <div className={styles.divider}>
            <span>Ya</span>
          </div>

          <form onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                placeholder="example@email.com"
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
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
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
            </div>

            <button type="submit" className={styles.btn} disabled={loading}>
              {loading ? 'Logging in...' : 'Login'}
            </button>
          </form>

          {error && <div className={`${styles.msg} ${styles.error}`}>{error}</div>}
          {success && <div className={`${styles.msg} ${styles.success}`}>{success}</div>}

          <p className={styles.bottomText}>
            Naya ho? <Link to="/signup">Create Account</Link>
          </p>

          <Link to="/" className={styles.backLink}>← Back to Home</Link>

          <div className={styles.trustRow}>
            <div className={styles.trustItem}><span>🔒</span> Secure</div>
            <div className={styles.trustItem}><span>⚡</span> Instant links</div>
            <div className={styles.trustItem}><span>🪙</span> CPM earning</div>
          </div>
        </div>

        {/* Instructions Section */}
        <div className={styles.instructionsCard}>
          <h2 className={styles.instructionsTitle}>Login Kaise Karein?</h2>
          <div className={styles.instructionsList}>
            <div className={styles.instructionItem}>
              <span className={styles.instructionIcon}>📧</span>
              <div>
                <h3>Email & Password Se</h3>
                <p>Apne registered email aur password se login karein. Agar account nahi hai to pehle signup karein.</p>
              </div>
            </div>
            <div className={styles.instructionItem}>
              <span className={styles.instructionIcon}>🔐</span>
              <div>
                <h3>Google Account Se</h3>
                <p>"Continue with Google" button par click karein aur apne Google account se quick login karein.</p>
              </div>
            </div>
            <div className={styles.instructionItem}>
              <span className={styles.instructionIcon}>✅</span>
              <div>
                <h3>Account Check Karein</h3>
                <p>Pehle se logged in ho to automatically dashboard par redirect ho jayenge.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Login;
