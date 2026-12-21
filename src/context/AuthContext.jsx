import { createContext, useContext, useState, useEffect } from 'react';
import { 
  onAuthStateChanged, 
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup
} from 'firebase/auth';
import { ref, get, onValue } from 'firebase/database';
import { auth, db } from '../firebase/config';
import { emailToKey, ensureUserNode, createUserNode, attachReferralCode } from '../firebase/utils';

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

  useEffect(() => {
    let unsubBan = null;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (unsubBan) {
        unsubBan();
        unsubBan = null;
      }
      setUser(currentUser);
      
      if (currentUser) {
        markAccountBrowserFlag();
        // Get user name from Firebase DB
        const emailKey = emailToKey(currentUser.email);
        unsubBan = onValue(
          ref(db, 'xRouteConfig/banned/' + emailKey),
          (banSnap) => {
            const val = banSnap.val();
            setBanInfo(val && val.banned !== false ? val : null);
          },
          () => setBanInfo(null),
        );
        try {
          const userRef = ref(db, "users/" + emailKey + "/profile");
          const snap = await get(userRef);
          if (snap.exists()) {
            const profile = snap.val();
            setUserName(profile.name || currentUser.displayName || currentUser.email.split('@')[0]);
          } else {
            setUserName(currentUser.displayName || currentUser.email.split('@')[0]);
          }
        } catch (err) {
          setUserName(currentUser.displayName || currentUser.email.split('@')[0]);
        }
      } else {
        setUserName('');
        setBanInfo(null);
      }
      
      setLoading(false);
    });

    return () => {
      if (unsubBan) unsubBan();
      unsubscribe();
    };
  }, []);

  const login = async (email, password) => {
    // Step 1: Sign in with email/password
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const user = cred.user;

    // Step 2: Ensure user node exists in RTDB (creates if missing, updates lastLogin if exists)
    await ensureUserNode(user);

    console.log('✅ Login complete - User node ensured in RTDB');
    return user;
  };

  const signup = async (email, password, name, refCode) => {
    // Step 1: Create auth user
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const user = cred.user;

    // Step 2: Update displayName
    await updateProfile(user, { displayName: name });

    // Step 3: Create RTDB node (EXACT same as HTML)
    await createUserNode(user, name);

    // Step 4: Attach referral code (if any)
    if (refCode) {
      try { await attachReferralCode(user, refCode); } catch (e) { console.warn('Referral attach failed:', e); }
    }

    console.log('✅ Signup complete - User and database node created');
    return user;
  };

  const googleLogin = async (refCode) => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const cred = await signInWithPopup(auth, provider);
    const mode = await ensureUserNode(cred.user);

    if (refCode && mode === "new") {
      try { await attachReferralCode(cred.user, refCode); } catch (e) { console.warn('Referral attach failed:', e); }
    }

    return { user: cred.user, mode };
  };

  const logout = async () => {
    await signOut(auth);
  };

  const value = {
    user,
    userName,
    loading,
    banInfo,
    login,
    signup,
    googleLogin,
    logout
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
