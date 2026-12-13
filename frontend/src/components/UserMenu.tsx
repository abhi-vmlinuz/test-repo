import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API } from '../App';
import Icon from './Icon';

interface UserMenuProps {
    user?: any;
    logout?: () => void;
    /** Show the notification bell inside the pill (participant pages). */
    withNotifications?: boolean;
}

type Notification = { id: string; title: string; message: string; read: boolean; time_ago: string };

/**
 * One account pill for every layout: notifications, avatar, name, role and a
 * menu with profile / admin / sign-out. Text truncates and the pill is capped
 * to the viewport so it never overflows.
 */
const UserMenu = ({ user, logout, withNotifications = false }: UserMenuProps) => {
    const name = user?.username || user?.name || '';
    const initials = (name || '?').substring(0, 2).toUpperCase();
    const roleLabel = user?.role === 'superadmin' ? 'ROOT' : (user?.role || 'user').toUpperCase();
    const isAdmin = ['admin', 'superadmin'].includes(user?.role);

    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [unread, setUnread] = useState(0);
    const [open, setOpen] = useState<'none' | 'notifications' | 'menu'>('none');
    const rootRef = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();

    const fetchNotifications = async () => {
        try {
            const { data } = await axios.get(`${API}/notifications`);
            setNotifications(data.notifications || []);
            setUnread(data.unread_count || 0);
        } catch { /* notifications are optional */ }
    };

    useEffect(() => {
        if (withNotifications) fetchNotifications();
    }, [withNotifications]);

    useEffect(() => {
        const outside = (event: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen('none');
        };
        document.addEventListener('mousedown', outside);
        return () => document.removeEventListener('mousedown', outside);
    }, []);

    const markAsRead = async (id: string) => {
        try { await axios.post(`${API}/notifications/${id}/read`); fetchNotifications(); } catch { /* ignore */ }
    };
    const markAllAsRead = async () => {
        try { await axios.post(`${API}/notifications/read-all`); fetchNotifications(); } catch { /* ignore */ }
    };

    return (
        <div
            ref={rootRef}
            className="relative flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 rounded-full border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]/90 py-1 pl-1 pr-1 shadow-sm backdrop-blur-md"
        >
            {withNotifications && (
                <div className="relative">
                    <button
                        onClick={() => setOpen(o => o === 'notifications' ? 'none' : 'notifications')}
                        className="relative flex h-8 w-8 items-center justify-center rounded-full text-[var(--m3e-on-surface-variant)] transition-colors hover:bg-[var(--app-surface-2)] hover:text-[var(--m3e-on-surface)]"
                        aria-label="Notifications"
                    >
                        <Icon name="notifications" className="text-[18px]" />
                        {unread > 0 && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[var(--m3e-error)] ring-1 ring-[var(--m3e-surface)]" />}
                    </button>
                    {open === 'notifications' && (
                        <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] shadow-lg">
                            <div className="flex items-center justify-between border-b border-[var(--m3e-outline-variant)]/50 px-3 py-2">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">Notifications</h3>
                                {unread > 0 && (
                                    <button onClick={markAllAsRead} className="text-xs font-medium text-[var(--m3e-primary)] hover:underline">Mark read</button>
                                )}
                            </div>
                            <div className="max-h-64 overflow-y-auto">
                                {notifications.length === 0 ? (
                                    <div className="p-6 text-center">
                                        <Icon name="notifications" className="mx-auto mb-2 block text-[28px] text-[var(--m3e-outline-variant)]" />
                                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">All caught up</p>
                                    </div>
                                ) : notifications.map(n => (
                                    <button
                                        key={n.id}
                                        onClick={() => markAsRead(n.id)}
                                        className={`flex w-full gap-3 border-b border-[var(--m3e-outline-variant)]/30 px-3 py-2.5 text-left transition-colors last:border-0 hover:bg-[var(--app-surface-1)] ${!n.read ? 'bg-[var(--app-surface-2)]/60' : ''}`}
                                    >
                                        <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${n.read ? 'bg-[var(--m3e-outline-variant)]' : 'bg-[var(--m3e-primary)]'}`} />
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm font-medium text-[var(--m3e-on-surface)]">{n.title}</span>
                                            <span className="mt-0.5 block line-clamp-2 text-xs text-[var(--m3e-on-surface-variant)]">{n.message}</span>
                                            <span className="mt-1 block font-mono text-[10px] text-[var(--m3e-on-surface-variant)]">{n.time_ago}</span>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            <Link to="/profile" className="flex min-w-0 items-center gap-2.5 rounded-full p-0.5 transition-colors hover:bg-[var(--app-surface-2)]">
                {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={name} className="h-8 w-8 shrink-0 rounded-full border border-[var(--m3e-outline-variant)]/40 object-cover" />
                ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--m3e-primary-container)] text-[10px] font-bold text-[var(--m3e-on-primary-container)]">
                        {initials}
                    </span>
                )}
                <span className="hidden min-w-0 pr-1 text-left sm:block">
                    <span className="block max-w-[120px] truncate text-xs font-semibold text-[var(--m3e-on-surface)]">{name}</span>
                    <span className="flex items-center gap-1 text-[10px] text-[var(--m3e-on-surface-variant)]">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--m3e-primary)]" />
                        {roleLabel}
                    </span>
                </span>
            </Link>

            <div className="relative">
                <button
                    onClick={() => setOpen(o => o === 'menu' ? 'none' : 'menu')}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--m3e-on-surface-variant)] transition-colors hover:bg-[var(--app-surface-2)] hover:text-[var(--m3e-on-surface)]"
                    aria-label="Account menu"
                >
                    <Icon name="expand_more" className="text-[18px]" />
                </button>
                {open === 'menu' && (
                    <div className="absolute right-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] py-1 shadow-lg">
                        <button onClick={() => { setOpen('none'); navigate('/profile'); }} className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-[var(--m3e-on-surface)] hover:bg-[var(--app-surface-1)]">
                            <Icon name="person" className="text-[16px]" /> Profile
                        </button>
                        {isAdmin && (
                            <button onClick={() => { setOpen('none'); navigate('/admin'); }} className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-[var(--m3e-on-surface)] hover:bg-[var(--app-surface-1)]">
                                <Icon name="admin_panel_settings" className="text-[16px]" /> Admin panel
                            </button>
                        )}
                        <button onClick={() => { setOpen('none'); logout?.(); }} className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-[var(--m3e-error)] hover:bg-[var(--m3e-error-container)]/40">
                            <Icon name="logout" className="text-[16px]" /> Sign out
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default UserMenu;
