import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Flag, Trophy, User, LogOut, Zap, Menu, X, Wifi } from 'lucide-react';
import { useState } from 'react';
import { M3eNavRail } from '@m3e/react/nav-rail';
import { M3eNavItem } from '@m3e/react/nav-bar';
import CreativeBackground from './CreativeBackground';

interface LayoutProps {
    user?: any;
    children: React.ReactNode;
    logout?: () => void;
    fullWidth?: boolean;
}

const Layout = ({ user, children, logout, fullWidth = false }: LayoutProps) => {
    const location = useLocation();
    const navigate = useNavigate();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    const navItems = [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
        { id: 'challenges', label: 'Challenges', icon: Flag, path: '/challenges' },
        { id: 'access', label: 'VPN Access', icon: Wifi, path: '/access' },
        { id: 'leaderboard', label: 'Leaderboard', icon: Trophy, path: '/leaderboard' },
        { id: 'profile', label: 'Profile', icon: User, path: '/profile' },
        { id: 'student', label: 'Student Portal', icon: Flag, path: '/student' },
        ...(user?.role === 'admin' || user?.role === 'superadmin'
            ? [{ id: 'admin', label: 'Admin Panel', icon: Zap, path: '/admin' }]
            : [])
    ];

    const isActive = (path: string) => location.pathname === path;

    const go = (event: Event, path: string) => {
        event.preventDefault();
        navigate(path);
        setMobileMenuOpen(false);
    };

    const navList = (
        <M3eNavRail mode="expanded" style={{ width: '100%' }}>
            {navItems.map((item) => (
                <M3eNavItem
                    key={item.id}
                    selected={isActive(item.path)}
                    onClick={(event: Event) => go(event, item.path)}
                >
                    <item.icon slot="icon" className="w-5 h-5" />
                    {item.label}
                </M3eNavItem>
            ))}
        </M3eNavRail>
    );

    return (
        <div className="min-h-screen flex font-sans relative overflow-x-hidden" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
            {/* Creative Background Elements */}
            <CreativeBackground />

            {/* Sidebar - Desktop */}
            <aside className="fixed left-0 top-0 bottom-0 w-64 border-r z-40 hidden lg:flex flex-col p-4 backdrop-blur-xl" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-light)' }}>
                {/* Logo */}
                <div className="mb-4 px-2">
                    <Link to="/" className="flex items-center gap-3 group">
                        <img src="/logo.png" alt="RLabZ" className="w-8 h-8 object-contain" />
                        <span className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>RLabZ</span>
                    </Link>
                </div>

                {/* Navigation */}
                <div className="flex-1 overflow-y-auto">
                    {navList}
                </div>

                {/* User Profile Snippet */}
                <div className="border-t pt-4 mt-2" style={{ borderColor: 'var(--border-light)' }}>
                    <Link to="/profile" className="flex items-center gap-3 p-2 rounded-lg hover:bg-black/5 transition-colors group cursor-pointer">
                        {user?.avatar_url ? (
                            <img
                                src={user.avatar_url}
                                alt={user?.username || user?.name}
                                className="w-8 h-8 rounded-md object-cover border shadow-sm"
                                style={{ borderColor: 'var(--border-light)' }}
                            />
                        ) : (
                            <div className="w-8 h-8 rounded-md flex items-center justify-center text-[10px] font-bold shadow-sm" style={{ backgroundColor: 'var(--bg-tertiary)', borderColor: 'var(--border-light)', borderWidth: 1, color: 'var(--text-primary)' }}>
                                {(user?.username || user?.name)?.substring(0, 2).toUpperCase()}
                            </div>
                        )}
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{user?.username || user?.name}</p>
                            <div className="flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                                <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{user?.role === 'superadmin' ? 'ROOT' : user?.role?.toUpperCase() || 'USER'}</p>
                            </div>
                        </div>
                    </Link>

                    <button
                        onClick={logout}
                        className="w-full mt-2 p-2 flex items-center justify-center gap-2 rounded-lg transition-colors text-xs hover:bg-black/5"
                        style={{ color: 'var(--text-muted)' }}
                    >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                    </button>

                    <div className="mt-3 px-1">
                        <p className="text-[10px] font-mono text-center" style={{ color: 'var(--text-muted)' }}>v2.0.4</p>
                    </div>
                </div>
            </aside>

            {/* Mobile Header */}
            <div className="lg:hidden fixed top-0 left-0 right-0 h-16 backdrop-blur-md border-b z-50 flex items-center justify-between px-4" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-light)' }}>
                <Link to="/" className="flex items-center gap-2">
                    <img src="/logo.png" alt="RLabZ" className="w-7 h-7 object-contain" />
                    <span className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>RLabZ</span>
                </Link>
                <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-2" style={{ color: 'var(--text-muted)' }} aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}>
                    {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                </button>
            </div>

            {/* Mobile Menu Overlay */}
            {mobileMenuOpen && (
                <div className="lg:hidden fixed inset-0 z-40 backdrop-blur-sm pt-20 px-4 overflow-y-auto" style={{ backgroundColor: 'var(--bg-primary)' }}>
                    {navList}
                    <button onClick={logout} className="flex w-full items-center justify-center gap-3 px-4 py-3 rounded-xl text-base font-medium mt-6" style={{ color: 'var(--error)', backgroundColor: 'var(--error-light)' }}>
                        <LogOut className="w-5 h-5" />
                        Logout
                    </button>
                </div>
            )}

            {/* Main Content Area */}
            <main className="flex-1 lg:ml-64 relative z-10 w-full pt-16 lg:pt-0 min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
                <div className={fullWidth ? "p-3 lg:p-4 w-full" : "py-8 px-6 lg:px-10 lg:py-10 max-w-7xl mx-auto"}>
                    {children}
                </div>
            </main>
        </div>
    );
};

export default Layout;
