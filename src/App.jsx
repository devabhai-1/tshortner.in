import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import PWAInstallPrompt from './components/PWAInstallPrompt'
import ErrorBoundary from './components/ErrorBoundary'

// Public Pages
import Home from './pages/Home'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Refrel from './pages/Refrel'

// Heavy pages (recharts / hls.js) — lazy load so home stays fast
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Links = lazy(() => import('./pages/Links'))
const Wallet = lazy(() => import('./pages/Wallet'))
const Profile = lazy(() => import('./pages/Profile'))
const Support = lazy(() => import('./pages/Support'))
const VideoPlayer = lazy(() => import('./pages/VideoPlayer'))

// Static Pages (Shortner)
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import SupportPublic from './pages/SupportPublic'
import ProfilePublic from './pages/ProfilePublic'

// T-Player App Dedicated Legal & Support Pages
import PlayerPrivacy from './pages/PlayerPrivacy'
import PlayerTerms from './pages/PlayerTerms'
import PlayerContact from './pages/PlayerContact'
import SDeepLink from './pages/SDeepLink'
const LinkRedirect = lazy(() => import('./pages/LinkRedirect'))

const LazyPage = ({ children }) => (
  <Suspense fallback={null}>{children}</Suspense>
)

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PWAInstallPrompt />
        <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/refrel" element={<Refrel />} />
        {/* Shortner Legal & Static Pages */}
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/support" element={<SupportPublic />} />
        <Route path="/profile" element={<ProfilePublic />} />

        {/* T-Player App Legal & Support Routes (Dedicated for Android App & Play Console) */}
        {/* Deep-link routes: tshortner.in/s/<id> → /video/<id> (SDeepLink),
            VideoPlayer me Android par T-Player app handoff hota hai */}
        <Route path="/s/:id" element={<SDeepLink />} />
        <Route path="/link/:id" element={
          <LazyPage><LinkRedirect /></LazyPage>
        } />
        <Route path="/site/:id" element={
          <LazyPage><LinkRedirect /></LazyPage>
        } />
        <Route path="/video/:id" element={
          <LazyPage><VideoPlayer /></LazyPage>
        } />

        <Route path="/player/privacy" element={<PlayerPrivacy />} />
        <Route path="/player/terms" element={<PlayerTerms />} />
        <Route path="/player/contact" element={<PlayerContact />} />
        <Route path="/t-player/privacy" element={<PlayerPrivacy />} />
        <Route path="/t-player/terms" element={<PlayerTerms />} />
        <Route path="/t-player/contact" element={<PlayerContact />} />

        {/* Protected Routes (Require Login) */}
        <Route path="/dashboard" element={
          <ProtectedRoute>
            <LazyPage><Dashboard /></LazyPage>
          </ProtectedRoute>
        } />
        <Route path="/links" element={
          <ProtectedRoute>
            <LazyPage><Links /></LazyPage>
          </ProtectedRoute>
        } />
        <Route path="/wallet" element={
          <ProtectedRoute>
            <LazyPage><Wallet /></LazyPage>
          </ProtectedRoute>
        } />
        <Route path="/profile/manage" element={
          <ProtectedRoute>
            <LazyPage><Profile /></LazyPage>
          </ProtectedRoute>
        } />
        <Route path="/support/manage" element={
          <ProtectedRoute>
            <LazyPage><Support /></LazyPage>
          </ProtectedRoute>
        } />
      </Routes>
    </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
