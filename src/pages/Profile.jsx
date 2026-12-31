import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/apiClient';
import { COUNTRIES } from '../data/countries';
import Layout from '../components/Layout';
import styles from './Profile.module.css';

function Profile() {
  const { user, refreshSession } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState('IN');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    const loadProfile = async () => {
      if (!user?.email) return;

      try {
        const res = await apiFetch('/api/profile');
        const profileData = res.profile || {};

        const nameVal = profileData.name || user.displayName || (user.email ? user.email.split("@")[0] : "User");
        const emailVal = profileData.email || user.email;
        const countryVal = profileData.country || "IN";

        setName(nameVal);
        setEmail(emailVal || "");
        setCountry(countryVal);

        setNote("Profile loaded successfully.");
        setLoading(false);
      } catch (err) {
        console.error(err);
        setNote("Profile load nahi ho paya — thodi der baad dobara try karo.");
        setLoading(false);
      }
    };

    loadProfile();
  }, [user]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNote('');

    const nameVal = name.trim();
    if (!nameVal) {
      alert("Name empty nahi ho sakta.");
      setSaving(false);
      return;
    }

    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: { name: nameVal, country },
      });

      if (refreshSession) {
        await refreshSession();
      }

      setNote("Profile successfully updated.");
    } catch (err) {
      console.error(err);
      setNote("Profile save nahi ho paya — thodi der baad dobara try karo.");
    }

    setSaving(false);
  };

  if (loading) {
    return (
      <Layout activeNav="profile">
        <div className={styles.loading}>Loading profile...</div>
      </Layout>
    );
  }

  return (
    <Layout activeNav="profile">
      <div className={styles.mainInner}>
        <div className={styles.pageTitle}>
          <h1>Profile</h1>
          <p>Account details, Telegram, aur legal pages.</p>
        </div>

        {/* Account Details */}
        <section>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h2>Account Details</h2>
            </div>

            <form onSubmit={handleSubmit}>
              <div className={styles.field}>
                <label htmlFor="name">Full Name</label>
                <input
                  type="text"
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="email">Email (login)</label>
                <input type="email" id="email" value={email} disabled />
                <span className={styles.note}>
                  Email login ka base hai, isko change karna ho to support se contact karo.
                </span>
              </div>

              <div className={styles.field}>
                <label htmlFor="country">Country</label>
                <select id="country" value={country} onChange={(e) => setCountry(e.target.value)}>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <button type="submit" className={styles.btnPrimary} disabled={saving}>
                {saving ? 'Saving...' : 'Save Profile'}
              </button>

              <p className={`${styles.note} ${note.includes('successfully') ? styles.noteSuccess : ''}`}>
                {note || "Yeh details aapke TShortner account se jude rehte hain."}
              </p>
            </form>
          </div>
        </section>

        {/* Legal & Policies */}
        <section>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h2>Legal & Policies</h2>
            </div>

            <div className={styles.policyLinks}>
              <span>
                Panel use karne se pehle <b>Privacy Policy</b> aur <b>Terms & Conditions</b> ek baar zaroor padhein.
              </span>

              <div className={styles.policyBtns}>
                <button className={styles.btnLink} type="button" onClick={() => navigate('/privacy')}>
                  📜 Privacy Policy
                </button>
                <button className={styles.btnLink} type="button" onClick={() => navigate('/terms')}>
                  ⚖️ Terms & Conditions
                </button>
              </div>

              <span className={styles.note}>
                Privacy aur Terms ke pages public hain — login ke bina bhi padhe ja
                sakte hain.
              </span>
            </div>
          </div>
        </section>
      </div>
    </Layout>
  );
}

export default Profile;
