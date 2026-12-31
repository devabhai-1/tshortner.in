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
    const currentPath = window.location.pathname || '';
    const nextPath = currentPath.startsWith('/refrel') ? '/refrel' : '/dashboard';
    const url =
      `/api/auth?action=googleStart&next=${encodeURIComponent(nextPath)}` +
      `${refCode ? `&ref=${encodeURIComponent(refCode)}` : ''}`;
    // Direct same-tab navigation avoids Cross-Origin-Opener-Policy popup blocks and mobile popup blockers
    window.location.assign(url);
    return new Promise(() => {});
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
