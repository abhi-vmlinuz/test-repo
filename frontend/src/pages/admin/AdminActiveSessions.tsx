
import { useState, useEffect } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import { Loading, InlineLoading } from '@/components/Loading';
import SymbolIcon from '@/components/Icon';
import { motion, AnimatePresence } from 'framer-motion';
import { M3eButton } from '@m3e/react/button';
import { M3eIconButton } from '@m3e/react/icon-button';

interface Session {
    id: string;
    user_id: string;
    user_name: string;
    user_email: string;
    user_avatar: string;
    ip_address: string;
    user_agent: string;
    created_at: string;
    last_activity_at: string;
    expires_at: string;
}

const AdminActiveSessions = () => {
    const [sessions, setSessions] = useState<Session[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    useEffect(() => {
        fetchSessions();
    }, []);

    const fetchSessions = async () => {
        setLoading(true);
        try {
            // Note: Ensure the backend endpoint /api/admin/sessions/active returns the expected data structure
            const res = await axios.get(`${API}/admin/sessions/active`);
            setSessions(res.data);
        } catch (err) {
            toast.error('Failed to load active sessions');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleLogout = async (sessionId) => {
        if (!confirm('Are you sure you want to force logout this session? The user will be logged out immediately.')) return;

        try {
            await axios.delete(`${API}/admin/sessions/active/${sessionId}`);
            toast.success('Session terminated successfully');
            setSessions(sessions.filter(s => s.id !== sessionId));
        } catch (err) {
            toast.error('Failed to terminate session');
            console.error(err);
        }
    };

    const filteredSessions = sessions.filter(s => {
        const query = search.toLowerCase();
        return (
            (s.user_name && s.user_name.toLowerCase().includes(query)) ||
            (s.user_email && s.user_email.toLowerCase().includes(query)) ||
            (s.ip_address && s.ip_address.includes(query))
        );
    });

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight text-[var(--m3e-on-surface)]">
                        <SymbolIcon name="shield" className="text-[32px]" />
                        Active Sessions
                    </h1>
                    <p className="mt-1 text-[var(--m3e-on-surface-variant)]">
                        Monitor and manage active user sessions. Superadmin access only.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <span className="flex items-center gap-2 rounded-full border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface-container-low)] px-4 py-2 text-sm font-medium text-[var(--m3e-on-surface-variant)]">
                        <SymbolIcon name="group" className="text-[16px]" />
                        {sessions.length} Active Users
                    </span>
                    <M3eIconButton variant="standard" onClick={fetchSessions} aria-label="Refresh sessions">
                        <SymbolIcon name="refresh" className="text-[20px]" />
                    </M3eIconButton>
                </div>
            </div>

            {/* Search Bar */}
            <div className="relative group">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                    <SymbolIcon name="search" className="text-[20px] text-[var(--m3e-on-surface-variant)] transition-colors group-focus-within:text-[var(--m3e-on-surface)]" />
                </div>
                <input
                    type="text"
                    className="block w-full rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface-container-low)] py-3.5 pl-11 pr-4 text-[var(--m3e-on-surface)] placeholder:text-[var(--m3e-on-surface-variant)] transition-all focus:border-[var(--m3e-primary)] focus:outline-none"
                    placeholder="Search by user, email, or IP address..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>

            {/* Table Card */}
            <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]">
                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                        <thead>
                            <tr className="border-b border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface-container-low)] text-xs uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">
                                <th className="px-6 py-4 font-semibold">User Identity</th>
                                <th className="px-6 py-4 font-semibold">Network Info</th>
                                <th className="px-6 py-4 font-semibold">Timestamps</th>
                                <th className="px-6 py-4 text-right font-semibold">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--m3e-outline-variant)]/50">
                            <AnimatePresence mode="popLayout">
                                {loading ? (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-12 text-center">
                                            <Loading label="Loading session data..." size={32} />
                                        </td>
                                    </tr>
                                ) : filteredSessions.length === 0 ? (
                                    <tr className="bg-[var(--m3e-surface-container-low)]">
                                        <td colSpan={4} className="px-6 py-12 text-center">
                                            <p className="font-medium text-[var(--m3e-on-surface-variant)]">No active sessions found matching your search.</p>
                                        </td>
                                    </tr>
                                ) : (
                                    filteredSessions.map((session) => (
                                        <motion.tr
                                            key={session.id}
                                            layout
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, scale: 0.95 }}
                                            transition={{ duration: 0.2 }}
                                            className="group transition-colors hover:bg-[var(--m3e-surface-container-low)]"
                                        >
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-4">
                                                    <div className="relative">
                                                        <img
                                                            src={session.user_avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(session.user_name || 'U')}&background=18181b&color=fff`}
                                                            className="w-10 h-10 rounded-xl object-cover border border-[var(--m3e-outline-variant)]/30 shadow-sm"
                                                            alt=""
                                                            onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(session.user_name || 'U')}&background=18181b&color=fff`; }}
                                                        />
                                                        <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></div>
                                                    </div>
                                                    <div>
                                                        <div className="font-semibold text-[var(--m3e-on-surface)]">{session.user_name || 'Unknown'}</div>
                                                        <div className="mt-0.5 font-mono text-xs text-[var(--m3e-on-surface-variant)]">{session.user_email}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center gap-2 text-sm text-[var(--m3e-on-surface)]">
                                                        <SymbolIcon name="public" className="text-[14px] text-[var(--m3e-on-surface-variant)]" />
                                                        <span className="font-mono bg-[var(--app-surface-2)] border border-[var(--m3e-outline-variant)]/40 px-1.5 py-0.5 rounded text-xs text-[var(--m3e-on-surface-variant)]">
                                                            {session.ip_address}
                                                        </span>
                                                    </div>
                                                    <div className="text-xs text-[var(--m3e-on-surface-variant)] truncate max-w-[200px] flex items-center gap-2" title={session.user_agent}>
                                                        <SymbolIcon name="monitor" className="text-[14px]" />
                                                        {session.user_agent.split(')')[0] + ')'}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center gap-2 text-xs text-[var(--m3e-on-surface-variant)]" title="Last Active">
                                                        <SymbolIcon name="schedule" className="text-[14px] text-amber-500" />
                                                        <span className="font-medium">Active:</span> {new Date(session.last_activity_at).toLocaleTimeString()}
                                                    </div>
                                                    <div className="flex items-center gap-2 text-xs text-[var(--m3e-on-surface-variant)]" title="Login Time">
                                                        <SymbolIcon name="calendar_month" className="text-[14px]" />
                                                        <span>Login:</span> {new Date(session.created_at).toLocaleString()}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <M3eButton variant="outlined" onClick={() => handleLogout(session.id)}>
                                                    Terminate
                                                </M3eButton>
                                            </td>
                                        </motion.tr>
                                    ))
                                )}
                            </AnimatePresence>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default AdminActiveSessions;
