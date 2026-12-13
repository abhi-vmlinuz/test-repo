import { useState, useEffect } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import SymbolIcon from '@/components/Icon';
import { M3eCard } from '@m3e/react/card';
import { M3eSwitch } from '@m3e/react/switch';

const AdminDashboard = () => {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [freeze, setFreeze] = useState<{ frozen: boolean; frozen_at: string | null } | null>(null);
    const [freezeBusy, setFreezeBusy] = useState(false);

    useEffect(() => {
        fetchDashboard();
        axios.get(`${API}/admin/leaderboard/freeze`)
            .then(res => setFreeze(res.data))
            .catch(() => setFreeze(null));
    }, []);

    const toggleFreeze = async (next: boolean) => {
        setFreezeBusy(true);
        try {
            const res = await axios.post(`${API}/admin/leaderboard/freeze`, { frozen: next });
            setFreeze(res.data);
            toast.success(next ? 'Scoreboard frozen' : 'Scoreboard unfrozen');
        } catch {
            toast.error('Failed to update the scoreboard freeze');
        } finally {
            setFreezeBusy(false);
        }
    };

    const fetchDashboard = async () => {
        try {
            const response = await axios.get(`${API}/admin/dashboard`);
            setStats(response.data);
        } catch (error) {
            toast.error('Failed to load dashboard');
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="p-8">
                <div className="animate-pulse space-y-6">
                    <div className="h-8 bg-[var(--app-surface-3)] rounded w-48" />
                    <div className="grid grid-cols-4 gap-6">
                        {[1, 2, 3, 4].map(i => (
                            <div key={i} className="h-32 bg-[var(--app-surface-3)] rounded-2xl" />
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    const statCards = [
        { label: 'Total Users', value: stats?.total_users || 0, icon: 'group', color: 'bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]' },
        { label: 'Challenges', value: stats?.total_challenges || 0, icon: 'flag', color: 'bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]' },
        { label: 'Categories', value: stats?.total_categories || 0, icon: 'folder_open', color: 'bg-[var(--m3e-tertiary-container)] text-[var(--m3e-on-tertiary-container)]' },
        { label: 'Submissions', value: stats?.correct_submissions || 0, icon: 'check_circle', color: 'bg-[var(--m3e-surface-container-highest)] text-[var(--m3e-on-surface)]' },
    ];

    return (
        <div className="p-8">
            {/* Header */}
            <div className="mb-8">
                <h1 className="text-3xl font-bold text-[var(--m3e-on-surface)]">Admin Dashboard</h1>
                <p className="mt-1 text-[var(--m3e-on-surface-variant)]">Platform overview and statistics</p>
            </div>

            {/* Stats Grid */}
            <div className="mb-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {statCards.map((stat, idx) => {
                    const iconName = stat.icon;
                    return (
                        <M3eCard key={idx} variant="outlined" className="m3e-card-tonal">
                            <div className="p-6">
                            <div className="mb-4 flex items-center justify-between">
                                <span className="text-sm text-[var(--m3e-on-surface-variant)]">{stat.label}</span>
                                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${stat.color}`}>
                                    <SymbolIcon name={iconName} className="text-[20px]" />
                                </div>
                            </div>
                            <div className="text-3xl font-bold text-[var(--m3e-on-surface)]">{stat.value}</div>
                            </div>
                        </M3eCard>
                    );
                })}
            </div>

            {/* Two Column Layout */}
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                {/* Top Users */}
                <M3eCard variant="outlined" className="m3e-card-tonal">
                    <div className="p-6">
                    <div className="mb-4 flex items-center justify-between">
                        <h2 className="text-lg font-semibold text-[var(--m3e-on-surface)]">Top Users</h2>
                        <SymbolIcon name="military_tech" className="text-[20px] text-amber-500" />
                    </div>
                    <div className="space-y-4">
                        {stats?.top_users?.length > 0 ? (
                            stats.top_users.map((user, idx) => (
                                <div key={user.id} className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${idx === 0 ? 'bg-amber-100 text-amber-600' :
                                            idx === 1 ? 'bg-[var(--app-surface-3)] text-[var(--m3e-on-surface-variant)]' :
                                                idx === 2 ? 'bg-orange-100 text-orange-600' :
                                                    'bg-[var(--m3e-surface-container-high)] text-[var(--m3e-on-surface-variant)]'
                                            }`}>
                                            {idx + 1}
                                        </span>
                                        <div>
                                            <p className="font-medium text-[var(--m3e-on-surface)]">{user.username}</p>
                                            <p className="text-xs text-[var(--m3e-on-surface-variant)]">{user.email}</p>
                                        </div>
                                    </div>
                                    <span className="font-mono font-bold text-[var(--m3e-on-surface)]">{user.score} pts</span>
                                </div>
                            ))
                        ) : (
                            <p className="py-8 text-center text-[var(--m3e-on-surface-variant)]">No users yet</p>
                        )}
                    </div>
                    </div>
                </M3eCard>

                {/* Recent Activity */}
                <M3eCard variant="outlined" className="m3e-card-tonal">
                    <div className="p-6">
                    <div className="mb-4 flex items-center justify-between">
                        <h2 className="text-lg font-semibold text-[var(--m3e-on-surface)]">Recent Solves</h2>
                        <SymbolIcon name="monitoring" className="text-[20px] text-emerald-500" />
                    </div>
                    <div className="space-y-4">
                        {stats?.recent_solves?.length > 0 ? (
                            stats.recent_solves.map((solve, idx) => (
                                <div key={idx} className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <SymbolIcon name="check_circle" className="text-[20px] text-emerald-500" />
                                        <div>
                                            <p className="font-medium text-[var(--m3e-on-surface)]">{solve.username}</p>
                                            <p className="text-xs text-[var(--m3e-on-surface-variant)]">solved {solve.challenge_title}</p>
                                        </div>
                                    </div>
                                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                                        {solve.solved_at ? new Date(solve.solved_at).toLocaleDateString() : '—'}
                                    </span>
                                </div>
                            ))
                        ) : (
                            <p className="py-8 text-center text-[var(--m3e-on-surface-variant)]">No recent activity</p>
                        )}
                    </div>
                    </div>
                </M3eCard>
            </div>

            {/* Platform health */}
            <M3eCard variant="outlined" className="m3e-card-tonal mt-8">
                <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-6">
                    <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                            <SymbolIcon name="monitor_heart" className="text-[20px]" />
                        </span>
                        <div>
                            <h3 className="font-semibold text-[var(--m3e-on-surface)]">Platform Health</h3>
                            <p className="mt-0.5 flex items-center gap-1 text-sm text-[var(--m3e-on-surface-variant)]">
                                <SymbolIcon name="check_circle" className="text-[14px] text-emerald-600" />
                                All systems operational
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-8">
                        {[
                            { label: 'Active Labs', value: stats?.active_containers || 0 },
                            { label: 'Total Attempts', value: stats?.total_submissions || 0 },
                            { label: 'Success Rate', value: `${stats?.total_submissions > 0 ? Math.round((stats.correct_submissions / stats.total_submissions) * 100) : 0}%` },
                        ].map((m) => (
                            <div key={m.label} className="text-center">
                                <p className="text-2xl font-bold text-[var(--m3e-on-surface)]">{m.value}</p>
                                <p className="text-xs text-[var(--m3e-on-surface-variant)]">{m.label}</p>
                            </div>
                        ))}
                    </div>
                </div>
                </div>
            </M3eCard>

            {/* Scoreboard */}
            {freeze && (
                <M3eCard variant="outlined" className="m3e-card-tonal mt-8">
                    <div className="p-6">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]">
                                    <SymbolIcon name="ac_unit" className="text-[20px]" />
                                </span>
                                <div>
                                    <h3 className="font-semibold text-[var(--m3e-on-surface)]">Freeze scoreboard</h3>
                                    <p className="mt-0.5 text-sm text-[var(--m3e-on-surface-variant)]">
                                        Scores stop updating for participants; final results may differ.
                                        {freeze.frozen_at ? ` Frozen since ${new Date(freeze.frozen_at).toLocaleString()}.` : ''}
                                    </p>
                                </div>
                            </div>
                            <M3eSwitch
                                checked={freeze.frozen}
                                disabled={freezeBusy}
                                onChange={(e: Event) => toggleFreeze((e.target as HTMLInputElement).checked)}
                            />
                        </div>
                    </div>
                </M3eCard>
            )}
        </div>
    );
};

export default AdminDashboard;
