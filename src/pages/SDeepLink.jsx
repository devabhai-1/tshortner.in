import { useEffect } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';

// /s/{id} (deeplink) → /video/{id} (player). App/OS shortcuts + tshortner.in/s/<id> dono yahi kholte hain.
export default function SDeepLink() {
  const { id } = useParams();
  const navigate = useNavigate();
  const valid = /^[a-zA-Z0-9_-]{1,128}$/.test(String(id || '').trim());

  useEffect(() => {
    if (valid) navigate(`/video/${String(id).trim()}`, { replace: true });
  }, [valid, id, navigate]);

  if (!valid) return <Navigate to="/" replace />;
  return null;
}
