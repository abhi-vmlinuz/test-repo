import { useState, useEffect } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import SymbolIcon from '@/components/Icon';
import { M3eBadge } from '@m3e/react/badge';
import { M3eFilterChip, M3eFilterChipSet } from '@m3e/react/chips';

const badgeStyle = (bg: string, fg: string): CSSProperties => ({
    '--m3e-badge-container-color': bg,
    '--m3e-badge-color': fg,
} as CSSProperties);

const AdminSubmissions = () => {
    const [submissions, setSubmissions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all'); // all, correct, incorrect

    useEffect(() => {
        fetchSubmissions();
    }, [filter]);

    const fetchSubmissions = async () => {
        try {
            const params = new URLSearchParams({ limit: '200' });
            if (filter === 'correct') params.append('solved_only', 'true');

            const response = await axios.get(`${API}/admin/submissions?${params}`);
            let data = response.data;

            // Client-side filter for incorrect if needed
            if (filter === 'incorrect') {
                data = data.filter(s => !s.solved);
            }

            setSubmissions(data);
        } catch (error) {
            toast.error('Failed to load submissions');
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="p-8">
                <div className="animate-pulse space-y-4">
                    {[1, 2, 3, 4, 5].map(i => (
                        <div key={i} className="h-16 bg-gray-200 rounded-xl" />
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="p-8">
            {/* Header */}
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-3xl font-bold text-[var(--m3e-on-surface)]">Submissions</h1>
                    <p className="mt-1 text-[var(--m3e-on-surface-variant)]">User progress and solve history</p>
                </div>
            </div>

            {/* Filters */}
            <div className="mb-6">
                <M3eFilterChipSet>
                    {['all', 'correct', 'incorrect'].map(f => (
                        <M3eFilterChip
                            key={f}
                            selected={filter === f}
                            onClick={() => setFilter(f)}
                        >
                            {f === 'all' ? 'All' : f === 'correct' ? 'Solved' : 'In Progress'}
                        </M3eFilterChip>
                    ))}
                </M3eFilterChipSet>
            </div>

            {/* Submissions Table */}
            <div className="overflow-hidden rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]">
                <table className="w-full">
                    <thead className="border-b border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface-container-low)]">
                        <tr>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">User</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Challenge</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Status</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Points</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Hints Used</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Date</th>
                        </tr>
                    </thead>
                    <tbody>
                        {submissions.map((sub, idx) => (
                            <tr key={idx} className="border-b border-[var(--m3e-outline-variant)]/50 last:border-0 hover:bg-[var(--m3e-surface-container-low)]">
                                <td className="px-6 py-4">
                                    <p className="font-medium text-[var(--m3e-on-surface)]">{sub.username}</p>
                                </td>
                                <td className="px-6 py-4">
                                    <p className="text-[var(--m3e-on-surface)]">{sub.challenge_title}</p>
                                </td>
                                <td className="px-6 py-4">
                                    {sub.solved ? (
                                        <M3eBadge style={badgeStyle('#D7F5DC', '#0A5220')}>Solved</M3eBadge>
                                    ) : (
                                        <M3eBadge style={badgeStyle('#F1F3F1', '#4A534A')}>In Progress</M3eBadge>
                                    )}
                                </td>
                                <td className="px-6 py-4 font-mono text-[var(--m3e-on-surface)]">
                                    {sub.solved ? `+${sub.score_earned || 0}` : '—'}
                                </td>
                                <td className="px-6 py-4 text-[var(--m3e-on-surface-variant)]">
                                    {sub.hints_used?.length || 0} hints
                                </td>
                                <td className="px-6 py-4 text-sm text-[var(--m3e-on-surface-variant)]">
                                    {sub.solved_at ? new Date(sub.solved_at).toLocaleString() : '—'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {submissions.length === 0 && (
                    <div className="py-12 text-center text-[var(--m3e-on-surface-variant)]">
                        No submissions found
                    </div>
                )}
            </div>

            {/* Stats */}
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] p-4 text-center">
                    <p className="text-2xl font-bold text-[var(--m3e-on-surface)]">{submissions.length}</p>
                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Total Records</p>
                </div>
                <div className="rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-primary-container)] p-4 text-center">
                    <p className="text-2xl font-bold text-[var(--m3e-on-primary-container)]">
                        {submissions.filter(s => s.solved).length}
                    </p>
                    <p className="text-xs text-[var(--m3e-on-primary-container)]">Solved</p>
                </div>
                <div className="rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface-container-low)] p-4 text-center">
                    <p className="text-2xl font-bold text-[var(--m3e-on-surface-variant)]">
                        {submissions.filter(s => !s.solved).length}
                    </p>
                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">In Progress</p>
                </div>
            </div>
        </div>
    );
};

export default AdminSubmissions;
