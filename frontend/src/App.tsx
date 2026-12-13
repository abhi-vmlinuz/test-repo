import { lazy, Suspense, useState, useEffect } from 'react';
import ScrollToTop from '@/components/ScrollToTop';
import { LoadingScreen } from '@/components/Loading';
import '@/App.css';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from '@/lib/toast';

// Routes are code-split: each page ships as its own chunk, so the first paint
// only pays for the login/landing screen instead of the whole app.
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const PricingPage = lazy(() => import('@/pages/PricingPage'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Challenges = lazy(() => import('@/pages/Challenges'));
const ChallengeDetail = lazy(() => import('@/pages/ChallengeDetail'));
const Leaderboard = lazy(() => import('@/pages/Leaderboard'));
const Profile = lazy(() => import('@/pages/Profile'));
const PublicProfile = lazy(() => import('@/pages/PublicProfile'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));
const TeamGate = lazy(() => import('@/pages/TeamGate'));

// Static/Info Pages
const AboutUs = lazy(() => import('@/pages/AboutUs'));
const Careers = lazy(() => import('@/pages/Careers'));
const Contact = lazy(() => import('@/pages/Contact'));
const Blog = lazy(() => import('@/pages/Blog'));
const Community = lazy(() => import('@/pages/Community'));

// Admin Pages
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('@/pages/admin/AdminDashboard'));
const AdminChallenges = lazy(() => import('@/pages/admin/AdminChallenges'));
const AdminCategories = lazy(() => import('@/pages/admin/AdminCategories'));
const AdminUsers = lazy(() => import('@/pages/admin/AdminUsers'));
const AdminSubmissions = lazy(() => import('@/pages/admin/AdminSubmissions'));
const AdminNexus = lazy(() => import('@/pages/admin/AdminNexus'));
const AdminInfra = lazy(() => import('@/pages/admin/AdminInfra'));
const AdminImageRegistry = lazy(() => import('@/pages/admin/AdminImageRegistry'));
const AdminTeams = lazy(() => import('@/pages/admin/AdminTeams'));
const AdminActiveSessions = lazy(() => import('@/pages/admin/AdminActiveSessions'));
const TerminalPage = lazy(() => import('@/pages/TerminalPage'));
const VPNAccess = lazy(() => import('@/pages/VPNAccess'));

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

export { API, toast };

// Axios interceptor for auth
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkAuth();
    // Euphoria event theme: white surfaces with the Doomsday green accent.
    localStorage.removeItem('rlabz-theme');
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.classList.remove('dark');
  }, []);

  const checkAuth = async () => {
    const token = localStorage.getItem('token');
    if (token) {
      try {
        const response = await axios.get(`${API}/auth/me`);
        setUser(response.data);
      } catch (error) {
        localStorage.removeItem('token');
      }
    }
    setLoading(false);
  };

  const logout = async () => {
    // Invalidate session in backend DB first (fire-and-forget)
    try {
      const sessionToken = localStorage.getItem('session_token');
      await axios.post(`${API}/auth/logout`,
        sessionToken ? { session_token: sessionToken } : {}
      );
    } catch {
      // Continue with local logout even if backend call fails
    }
    localStorage.removeItem('token');
    localStorage.removeItem('session_token');
    window.dispatchEvent(new Event('token-changed'));
    setUser(null);
    toast.success('Logged out successfully');
  };

  // Check if user is admin
  const isAdmin = user && ['admin', 'superadmin'].includes(user.role);

  // Participants must be in a team before any CTF route. The backend enforces
  // the same rule (403 TEAM_REQUIRED); this is only the UX half of it.
  const participantRoute = (element) => {
    if (!user) return <Navigate to="/login" />;
    if (user.role === 'user' && !user.team_id) return <Navigate to="/team" />;
    return element;
  };

  if (loading) {
    return (
      <LoadingScreen label="Loading..." />
    );
  }

  return (
      <div className="App">
        <BrowserRouter>
          <ScrollToTop />
          <Suspense fallback={<LoadingScreen label="Loading..." />}>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={user ? <Navigate to="/dashboard" /> : <LandingPage />} />
            <Route path="/login" element={user ? <Navigate to="/dashboard" /> : <LoginPage setUser={setUser} />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/pricing" element={<PricingPage user={user} />} />
            <Route path="/about" element={<AboutUs />} />
            <Route path="/careers" element={<Careers />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/community" element={<Community />} />

            {/* Protected CTF routes */}
            <Route path="/team" element={user ? <TeamGate user={user} setUser={setUser} logout={logout} /> : <Navigate to="/login" />} />
            <Route path="/dashboard" element={participantRoute(<Dashboard user={user} logout={logout} />)} />
            <Route path="/challenges" element={participantRoute(<Challenges user={user} logout={logout} />)} />
            <Route path="/challenges/:id" element={participantRoute(<ChallengeDetail user={user} logout={logout} />)} />
            <Route path="/leaderboard" element={participantRoute(<Leaderboard user={user} logout={logout} />)} />
            <Route path="/profile" element={participantRoute(<Profile user={user} logout={logout} setUser={setUser} />)} />
            <Route path="/profile/:userId" element={participantRoute(<PublicProfile user={user} logout={logout} />)} />
            <Route path="/access" element={participantRoute(<VPNAccess user={user} logout={logout} />)} />
            <Route path="/terminal/:vmId" element={participantRoute(<TerminalPage />)} />


            {/* Admin routes */}
            <Route
              path="/admin"
              element={isAdmin ? <AdminLayout user={user} logout={logout} /> : <Navigate to="/dashboard" />}
            >
              <Route index element={<AdminDashboard />} />
              <Route path="challenges" element={<AdminChallenges />} />
              <Route path="categories" element={<AdminCategories />} />
              <Route path="users" element={<AdminUsers user={user} />} />
              <Route path="teams" element={<AdminTeams />} />
              <Route path="submissions" element={<AdminSubmissions />} />
              <Route path="nexus" element={<AdminNexus user={user} logout={logout} />} />
              <Route path="infra" element={<AdminInfra />} />
              <Route path="registry" element={<AdminImageRegistry />} />
              {user?.role === 'superadmin' && (
                <>
                  <Route path="sessions" element={<AdminActiveSessions />} />
                </>
              )}
            </Route>
          </Routes>
          </Suspense>
        </BrowserRouter>
      </div>
  );
}

export default App;
