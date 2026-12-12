import { useState, useEffect } from 'react';
import ScrollToTop from '@/components/ScrollToTop';
import { LoadingScreen } from '@/components/Loading';
import '@/App.css';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import axios from 'axios';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import LandingPage from '@/pages/LandingPage';
import LoginPage from '@/pages/LoginPage';
import PricingPage from '@/pages/PricingPage';
import Dashboard from '@/pages/Dashboard';
import Challenges from '@/pages/Challenges';
import ChallengeDetail from '@/pages/ChallengeDetail';
import Leaderboard from '@/pages/Leaderboard';
import Profile from '@/pages/Profile';
import PublicProfile from '@/pages/PublicProfile';
import ResetPasswordPage from '@/pages/ResetPasswordPage';
import TeamGate from '@/pages/TeamGate';

// Static/Info Pages
import AboutUs from '@/pages/AboutUs';
import Careers from '@/pages/Careers';
import Contact from '@/pages/Contact';
import Blog from '@/pages/Blog';
import Community from '@/pages/Community';
import Documentation from '@/pages/Documentation';
import Terms from '@/pages/Terms';
import Privacy from '@/pages/Privacy';
import Cookie from '@/pages/Cookie';

// Admin Pages
import AdminLayout from '@/pages/admin/AdminLayout';
import AdminDashboard from '@/pages/admin/AdminDashboard';
import AdminChallenges from '@/pages/admin/AdminChallenges';
import AdminCategories from '@/pages/admin/AdminCategories';
import AdminUsers from '@/pages/admin/AdminUsers';
import AdminSubmissions from '@/pages/admin/AdminSubmissions';
import AdminNexus from '@/pages/admin/AdminNexus';
import AdminInfra from '@/pages/admin/AdminInfra';
import AdminImageRegistry from '@/pages/admin/AdminImageRegistry';
import AdminTeams from '@/pages/admin/AdminTeams';
import AdminActiveSessions from '@/pages/admin/AdminActiveSessions';
import TerminalPage from '@/pages/TerminalPage';
import VPNAccess from '@/pages/VPNAccess';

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
            <Route path="/documentation" element={<Documentation />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/cookie" element={<Cookie />} />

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
        </BrowserRouter>
        <Toaster
          position="top-right"
          closeButton={true}
          toastOptions={{
            style: {
              background: 'var(--bg-primary)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-light)',
            },
            className: 'shadow-lg',
          }}
        />
      </div>
  );
}

export default App;
