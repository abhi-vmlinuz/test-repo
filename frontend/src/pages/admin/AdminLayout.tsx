import { useState, useEffect } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate, Link, Outlet, useLocation } from 'react-router-dom';
import { toast } from '../../App';
import CreativeBackground from '../../components/CreativeBackground';
import Icon from '../../components/Icon';
import { M3eNavRail } from '@m3e/react/nav-rail';
import { M3eNavItem } from '@m3e/react/nav-bar';

const RAIL_EXPANDED = 272;
const RAIL_COMPACT = 96;

const AdminLayout = ({ user, logout }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const [railExpanded, setRailExpanded] = useState(true);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    // Check if user is admin
    useEffect(() => {
        if (!user || !['admin', 'superadmin'].includes(user.role)) {
            toast.error('Admin access required');
            navigate('/dashboard');
        }
    }, [user, navigate]);

    const navItems = [
        { id: 'dashboard', icon: 'dashboard', label: 'Dashboard', path: '/admin' },
        { id: 'challenges', icon: 'flag', label: 'Challenges', path: '/admin/challenges' },
        { id: 'categories', icon: 'folder', label: 'Categories', path: '/admin/categories' },
        { id: 'users', icon: 'group', label: 'Users', path: '/admin/users' },
        { id: 'teams', icon: 'groups', label: 'Teams', path: '/admin/teams' },
        { id: 'submissions', icon: 'description', label: 'Submissions', path: '/admin/submissions' },
        { id: 'registry', icon: 'package_2', label: 'Image Registry', path: '/admin/registry' },
        { id: 'nexus', icon: 'cloud', label: 'Nexus Engine', path: '/admin/nexus' },
        { id: 'infra', icon: 'dns', label: 'Infrastructure', path: '/admin/infra' },
        ...(user?.role === 'superadmin' ? [
            { id: 'active-sessions', icon: 'shield_person', label: 'Active Sessions', path: '/admin/sessions' },
        ] : []),
    ];

    const isActive = (path) => {
        if (path === '/admin') return location.pathname === '/admin';
        return location.pathname.startsWith(path);
    };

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

    const initials = (user?.username || user?.name || 'AD').substring(0, 2).toUpperCase();
    const roleLabel = user?.role === 'superadmin' ? 'ROOT' : (user?.role || 'admin').toUpperCase();

    const profileSnippet = (
        <div className="flex items-center gap-1 rounded-full bg-white/85 backdrop-blur-md border border-black/5 shadow-sm pl-1.5 pr-1 py-1">
            <Link to="/profile" className="flex items-center gap-2.5 min-w-0 rounded-full hover:bg-black/5 transition-colors p-0.5">
                <span className="w-8 h-8 rounded-full bg-[#8FD3F4] text-[#0B3B57] flex items-center justify-center text-[10px] font-bold">
                    {initials}
                </span>
                <span className="hidden sm:block min-w-0 pr-1 text-left">
                    <span className="block text-xs font-semibold truncate max-w-[130px] text-zinc-800">{user?.username}</span>
                    <span className="flex items-center gap-1 text-[10px] text-gray-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                        {roleLabel}
                    </span>
                </span>
            </Link>
            <button
                onClick={logout}
                className="p-2 rounded-full hover:bg-black/5 transition-colors text-gray-500"
                title="Sign out"
                aria-label="Sign out"
            >
                <Icon name="logout" className="text-[18px]" />
            </button>
        </div>
    );

    if (!user || !['admin', 'superadmin'].includes(user.role)) {
        return null;
    }

    return (
        <div className="min-h-screen flex text-slate-900 font-sans relative overflow-x-hidden bg-[var(--bg-primary)]">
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
                            <span className="min-w-0">
                                <span className="block text-lg font-bold tracking-tight text-zinc-900 leading-none truncate">RLabZ</span>
                                <span className="text-[10px] uppercase font-bold text-red-600 tracking-wider">Admin Panel</span>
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

                <div className="px-3">
                    <Link
                        to="/dashboard"
                        className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-gray-500 hover:text-zinc-900 hover:bg-black/5 transition-all"
                    >
                        <Icon name="arrow_back" className="text-[18px]" />
                        {railExpanded && 'Back to Platform'}
                    </Link>
                </div>
            </aside>

            {/* Profile - top right */}
            <header className="fixed top-0 right-0 z-50 p-4 flex justify-end pointer-events-none">
                <div className="pointer-events-auto">{profileSnippet}</div>
            </header>

            {/* Mobile header */}
            <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-white/80 backdrop-blur-md border-b border-gray-100 z-50 flex items-center justify-between px-4">
                <Link to="/" className="flex items-center gap-2">
                    <img src="/logo.png" alt="RLabZ" className="w-7 h-7 object-contain" />
                    <div>
                        <span className="block text-lg font-bold tracking-tight text-zinc-900 leading-none">RLabZ</span>
                        <span className="text-[10px] uppercase font-bold text-red-600 tracking-wider">Admin</span>
                    </div>
                </Link>
                <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-2 text-gray-500" aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}>
                    <Icon name={mobileMenuOpen ? 'close' : 'menu'} />
                </button>
            </div>

            {/* Mobile menu */}
            {mobileMenuOpen && (
                <div className="lg:hidden fixed inset-0 z-40 bg-white/95 backdrop-blur-sm pt-20 px-6 overflow-y-auto">
                    <nav className="space-y-4">
                        {navList(true)}
                        <Link
                            to="/dashboard"
                            className="flex items-center gap-4 px-4 py-3 rounded-xl text-lg font-medium text-gray-500 bg-gray-50 mt-4"
                        >
                            <Icon name="arrow_back" /> Back to Platform
                        </Link>
                        <button onClick={logout} className="flex w-full items-center gap-4 px-4 py-3 rounded-xl text-lg font-medium text-red-500 bg-red-50 mt-8">
                            <Icon name="logout" /> Logout
                        </button>
                    </nav>
                </div>
            )}

            {/* Main content - curved panel beside the rail */}
            <main
                className="flex-1 relative z-10 w-full pt-16 lg:pt-3 lg:pr-3 transition-[margin] duration-300 ease-out lg:ml-[var(--rail)]"
                style={{ '--rail': `${railWidth}px` } as CSSProperties}
            >
                <div className="py-4 px-4 sm:px-6 lg:py-3 lg:pl-0">
                    <div className="bg-white/80 backdrop-blur-xl border border-white/70 shadow-[0_10px_50px_rgba(22,29,22,0.08)] rounded-[2rem] lg:rounded-tl-[3rem] lg:rounded-bl-[3rem] min-h-[calc(100vh-1.5rem)] p-4 sm:p-6 lg:p-8">
                        <div className="p-2 lg:p-4 max-w-[1600px] mx-auto">
                            <Outlet />
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default AdminLayout;
