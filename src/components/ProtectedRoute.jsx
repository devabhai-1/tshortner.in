import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from './LoadingSpinner';

function ProtectedRoute({ children }) {
  const { user, loading, banInfo, logout } = useAuth();

  if (loading) {
    return <LoadingSpinner message="Loading..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (banInfo?.banned) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          background: '#0b1220',
          color: '#e5e7eb',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            maxWidth: '440px',
            width: '100%',
            padding: '28px 24px',
            borderRadius: '16px',
            background: '#111827',
            border: '1px solid rgba(239, 68, 68, 0.45)',
            boxShadow: '0 24px 50px rgba(0, 0, 0, 0.45)',
          }}
        >
          <div style={{ fontSize: '40px', marginBottom: '10px' }}>🚫</div>
          <h2 style={{ margin: '0 0 10px', fontSize: '20px', color: '#fca5a5' }}>
            Account Banned / Suspended
          </h2>
          <p style={{ margin: '0 0 12px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.55 }}>
            Aapka account admin dwara ban kar diya gaya hai.
            {banInfo.reason ? ` Reason: ${banInfo.reason}` : ''}
          </p>
          <p style={{ margin: '0 0 18px', fontSize: '13.5px', color: '#94a3b8', lineHeight: 1.5 }}>
            Adhik jankari ke liye Telegram par{' '}
            <a
              href="https://t.me/tshortner_team"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: '#60a5fa', fontWeight: 700, textDecoration: 'underline' }}
            >
              @tshortner_team
            </a>{' '}
            se connect karein.
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a
              href="https://t.me/tshortner_team"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                background: '#2563eb',
                color: '#fff',
                fontWeight: 600,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              ✈️ Contact @tshortner_team
            </a>
            <button
              type="button"
              onClick={() => logout()}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                background: 'rgba(239, 68, 68, 0.16)',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                color: '#fca5a5',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}

export default ProtectedRoute;
