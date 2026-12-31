import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/apiClient';

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userName, setUserName] = useState('');
  const [loading, setLoading] = useState(true);
  const [banInfo, setBanInfo] = useState(null);

  const markAccountBrowserFlag = () => {
    try {
      localStorage.setItem('ts_has_account', '1');
      localStorage.setItem('ts_wlcm', '1');
      sessionStorage.setItem('ts_wlcm', '1');
    } catch { /* ignore */ }
  };

  const refreshSession = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth');
      if (res.authenticated && res.user) {
        markAccountBrowserFlag();
        setUser(res.user);
        setBanInfo(res.banInfo || null);
        setUserName(res.userName || res.user.displayName || res.user.email.split('@')[0]);
        return res;
      }
      setUser(null);
      setUserName('');
      setBanInfo(null);
      return null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await refreshSession();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshSession]);

  useEffect(() => {
    if (!user) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshSession();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [user, refreshSession]);

  const login = async (email, password) => {
    const res = await apiFetch('/api/auth', {
      method: 'POST',
      body: { action: 'login', email, password },
    });
    markAccountBrowserFlag();
    setUser(res.user);
    setBanInfo(res.banInfo || null);
    setUserName(res.userName || res.user?.displayName || '');
    return res.user;
  };

  const signup = async (email, password, name, refCode) => {
    const res = await apiFetch('/api/auth', {
      method: 'POST',
      body: { action: 'signup', email, password, name, refCode },
    });
    markAccountBrowserFlag();
    setUser(res.user);
    setBanInfo(null);
    setUserName(res.userName || name || '');
    return res.user;
  };

  const googleLogin = (refCode) => {
    return new Promise((resolve, reject) => {
      const w = 500;
      const h = 620;
      const left = Math.max(0, Math.round((window.screen.width - w) / 2));
      const top = Math.max(0, Math.round((window.screen.height - h) / 2));
      const url = `/api/auth?action=googleStart${refCode ? `&ref=${encodeURIComponent(refCode)}` : ''}`;

      const popup = window.open(
        url,
        'ts_google_login',
        `width=${w},height=${h},left=${left},top=${top},menubar=no,toolbar=no,status=no`,
      );

      if (!popup) {
        // Popup blocked (e.g. mobile in-app browser) — direct redirect fallback
        window.location.href = url;
        return;
      }

      let finished = false;
      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        clearInterval(closeTimer);
      };

      const finishSuccess = async (mode) => {
        if (finished) return;
        finished = true;
        cleanup();
        const session = await refreshSession();
        if (session && session.user) {
          resolve({ user: session.user, mode: mode || 'existing' });
        } else {
          const err = new Error('Google login complete nahi ho paya.');
          err.code = 'auth/popup-closed-by-user';
          reject(err);
        }
      };

      const finishError = (msg, code = 'auth/popup-closed-by-user') => {
        if (finished) return;
        finished = true;
        cleanup();
        const err = new Error(msg || 'Google login failed.');
        err.code = code;
        reject(err);
      };

      const onMessage = async (event) => {
        if (event.origin !== window.location.origin) return;
        const data = event.data;
        if (!data || data.type !== 'ts_auth_done') return;
        if (data.ok) {
          await finishSuccess(data.mode);
        } else {
          finishError(data.error || 'Google login failed.');
        }
      };

      window.addEventListener('message', onMessage);

      const closeTimer = setInterval(async () => {
        if (popup.closed && !finished) {
          // Give message a moment or verify if session cookie was set before close
          const session = await refreshSession();
          if (session && session.user) {
            finishSuccess('existing');
          } else {
            finishError('Popup closed. Dobara try karein.', 'auth/popup-closed-by-user');
          }
        }
      }, 500);
    });
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth', { method: 'POST', body: { action: 'logout' } });
    } catch { /* ignore */ }
    setUser(null);
    setUserName('');
    setBanInfo(null);
  };

  const value = {
    user,
    userName,
    loading,
    banInfo,
    login,
    signup,
    googleLogin,
    logout,
    refreshSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
