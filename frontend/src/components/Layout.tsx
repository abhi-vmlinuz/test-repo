import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { M3eNavRail } from '@m3e/react/nav-rail';
import { M3eNavItem } from '@m3e/react/nav-bar';
import CreativeBackground from './CreativeBackground';
import Icon from './Icon';

interface LayoutProps {
    user?: any;
    children: React.ReactNode;
    logout?: () => void;
    fullWidth?: boolean;
}

const RAIL_EXPANDED = 272;
const RAIL_COMPACT = 96;

const Layout = ({ user, children, logout, fullWidth = false }: LayoutProps) => {
    const location = useLocation();
    const navigate = useNavigate();
    const [railExpanded, setRailExpanded] = useState(true);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';

    const navItems = [
        { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', path: '/dashboard' },
        { id: 'challenges', label: 'Challenges', icon: 'flag', path: '/challenges' },
        { id: 'access', label: 'VPN Access', icon: 'wifi', path: '/access' },
        { id: 'leaderboard', label: 'Leaderboard', icon: 'emoji_events', path: '/leaderboard' },
        { id: 'profile', label: 'Profile', icon: 'person', path: '/profile' },
        { id: 'student', label: 'Student Portal', icon: 'school', path: '/student' },
        ...(isAdmin
            ? [{ id: 'admin', label: 'Admin Panel', icon: 'admin_panel_settings', path: '/admin' }]
            : [])
    ];

    const isActive = (path: string) =>
        path === '/dashboard' ? location.pathname === path : location.pathname.startsWith(path);

    const go = (event: Event, path: string) => {
        event.preventDefault();
        navigate(path);
        setMobileMenuOpen(false);
    };

    const railWidth = railExpanded ? RAIL_EXPANDED : RAIL_COMPACT;

    const navList = (expanded: boolean) => (
        <M3eNavRail mode={expanded ? 'expanded' : 'compact'} style={{ width: '100%' }}>
            {navItems.map((item) => {
                const active = isActive(item.path);
                return (
                    <M3eNavItem
                        key={item.id}
                        selected={active}
                        onClick={(event: Event) => go(event, item.path)}
                    >
                        <Icon slot="icon" name={item.icon} filled={active} className="text-[22px]" />
                        {item.label}
                    </M3eNavItem>
                );
            })}
        </M3eNavRail>
    );

    const initials = (user?.username || user?.name || '?').substring(0, 2).toUpperCase();
    const roleLabel = user?.role === 'superadmin' ? 'ROOT' : (user?.role || 'user').toUpperCase();

    const profileSnippet = (
        <div className="flex items-center gap-1 rounded-full bg-white/80 backdrop-blur-md border border-black/5 shadow-sm pl-1.5 pr-1 py-1">
            <Link to="/profile" className="flex items-center gap-2.5 min-w-0 rounded-full hover:bg-black/5 transition-colors p-0.5">
                {user?.avatar_url ? (
                    <img
                        src={user.avatar_url}
                        alt={user?.username || user?.name}
                        className="w-8 h-8 rounded-full object-cover border border-black/5"
                    />
                ) : (
                    <span className="w-8 h-8 rounded-full bg-[#C9F27A] text-[#3A4D00] flex items-center justify-center text-[10px] font-bold">
                        {initials}
                    </span>
                )}
                <span className="hidden sm:block min-w-0 pr-1 text-left">
                    <span className="block text-xs font-semibold truncate max-w-[130px]" style={{ color: 'var(--text-primary)' }}>
                        {user?.username || user?.name}
                    </span>
                    <span className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                        {roleLabel}
                    </span>
                </span>
            </Link>
            <button
                onClick={logout}
                className="p-2 rounded-full hover:bg-black/5 transition-colors"
                title="Sign out"
                aria-label="Sign out"
            >
                <Icon name="logout" className="text-[18px]" />
            </button>
        </div>
    );

    return (
        <div
            className="min-h-screen relative overflow-x-hidden"
            style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
        >
            <CreativeBackground />

            {/* Navigation rail - desktop, collapsible */}
            <aside
                className="fixed left-0 top-0 bottom-0 z-40 hidden lg:flex flex-col gap-3 py-5 transition-[width] duration-300 ease-out"
                style={{ width: railWidth }}
            >
                <div className="flex items-center justify-between px-4">
                    <Link to="/" className="flex items-center gap-2.5 min-w-0">
                        <img src="/logo.png" alt="RLabZ" className="w-8 h-8 object-contain shrink-0" />
                        {railExpanded && (
                            <span className="text-lg font-bold tracking-tight truncate" style={{ color: 'var(--text-primary)' }}>
                                RLabZ
                            </span>
                        )}
                    </Link>
                    <button
                        onClick={() => setRailExpanded((value) => !value)}
                        className="p-1.5 rounded-full hover:bg-black/5 transition-colors shrink-0"
                        title={railExpanded ? 'Collapse navigation' : 'Expand navigation'}
                        aria-label={railExpanded ? 'Collapse navigation' : 'Expand navigation'}
                    >
                        <Icon name={railExpanded ? 'left_panel_close' : 'right_panel_open'} className="text-[20px]" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto px-2">
                    {navList(railExpanded)}
                </div>

                <div className="px-4 text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    {railExpanded ? 'v2.0.4 · Euphoria' : 'v2.0.4'}
                </div>
            </aside>

            {/* Profile - top right */}
            <header className="fixed top-0 right-0 z-50 p-4 flex justify-end pointer-events-none">
                <div className="pointer-events-auto">{profileSnippet}</div>
            </header>

            {/* Mobile header */}
            <div
                className="lg:hidden fixed top-0 left-0 right-0 h-16 backdrop-blur-md border-b z-50 flex items-center justify-between px-4"
                style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-light)' }}
            >
                <Link to="/" className="flex items-center gap-2">
                    <img src="/logo.png" alt="RLabZ" className="w-7 h-7 object-contain" />
                    <span className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>RLabZ</span>
                </Link>
                <button
                    onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                    className="p-2"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                >
                    <Icon name={mobileMenuOpen ? 'close' : 'menu'} />
                </button>
            </div>

            {/* Mobile menu */}
            {mobileMenuOpen && (
                <div
                    className="lg:hidden fixed inset-0 z-40 backdrop-blur-sm pt-20 px-4 overflow-y-auto"
                    style={{ backgroundColor: 'var(--bg-primary)' }}
                >
                    {navList(true)}
                    <button
                        onClick={logout}
                        className="flex w-full items-center justify-center gap-3 px-4 py-3 rounded-xl text-base font-medium mt-6"
                        style={{ color: 'var(--error)', backgroundColor: 'var(--error-light)' }}
                    >
                        <Icon name="logout" /> Logout
                    </button>
                </div>
            )}

            {/* Main content - curved panel beside the rail */}
            <main
                className="relative z-10 min-h-screen pt-[76px] lg:pt-3 lg:pr-3 transition-[margin] duration-300 ease-out lg:ml-[var(--rail)]"
                style={{ '--rail': `${railWidth}px` } as CSSProperties}
            >
                <div className={fullWidth ? 'p-0 sm:p-2' : 'py-4 px-4 sm:px-6 lg:py-3 lg:pl-0'}>
                    <div className={`bg-white/75 backdrop-blur-xl border border-white/70 shadow-[0_10px_50px_rgba(22,29,22,0.08)] rounded-[2rem] lg:rounded-tl-[3rem] lg:rounded-bl-[3rem] min-h-[calc(100vh-1.5rem)] ${fullWidth ? 'p-0' : 'p-4 sm:p-6 lg:p-8'}`}>
                        {children}
                    </div>
                </div>
            </main>
        </div>
    );
};

export default Layout;
