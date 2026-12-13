import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API } from '../App';
import Icon from '@/components/Icon';
import { M3eCard } from '@m3e/react/card';
import { M3eButton } from '@m3e/react/button';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';

/** M3E-toned series palette: primary green first, then tertiary/secondary family. */
const SERIES_COLORS = ['#006e2f', '#9e4036', '#4f6b8a', '#8a5a00', '#6c4ba0', '#00796b', '#a03a6e', '#5d6b00'];

type Point = { t: string; score: number };
type TeamSeries = { id: string; name: string; rank: number; score: number; points: Point[] };
type CumulativeResponse = { frozen: boolean; frozen_at: string | null; teams: TeamSeries[] };

interface Props {
    isAdmin?: boolean;
    className?: string;
    /** Keep the team names but hide the plotted lines (no real history yet). */
    linesHidden?: boolean;
}

/** Team cumulative score chart. Download is admin-only; everyone else just views. */
const CumulativeScoresChart = ({ isAdmin = false, className = '', linesHidden = false }: Props) => {
    const [data, setData] = useState<CumulativeResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [hidden, setHidden] = useState<Set<string>>(new Set());
    const [scale, setScale] = useState<'clock' | 'elapsed'>('clock');
    const [fullscreen, setFullscreen] = useState(false);

    useEffect(() => {
        let alive = true;
        axios.get(`${API}/leaderboard/cumulative`)
            .then(res => { if (alive) setData(res.data); })
            .catch(() => {
                // TEMP: the cumulative endpoint is not deployed yet - derive a
                // two-point series from the existing leaderboard page data.
                return axios.get(`${API}/leaderboard/teams`)
                    .then(res => {
                        if (!alive) return;
                        const board = res.data;
                        const solves = (board.teams ?? []).map((t: any) => t.last_solve).filter(Boolean).sort();
                        const startMs = solves.length
                            ? new Date(solves[0]).getTime()
                            : Date.now() - 60 * 60 * 1000;
                        const start = new Date(startMs).toISOString();
                        setData({
                            frozen: board.frozen,
                            frozen_at: board.frozen_at,
                            teams: (board.teams ?? []).map((t: any) => {
                                const endMs = t.last_solve ? new Date(t.last_solve).getTime() : startMs;
                                const stepMs = Math.max(startMs, endMs - 1000);
                                return {
                                    id: t.id,
                                    name: t.name,
                                    rank: t.rank,
                                    score: t.score,
                                    // real data only knows each team's final score and
                                    // its last solve, so draw a step (flat, then up)
                                    // instead of a misleading straight ramp.
                                    points: [
                                        { t: start, score: 0 },
                                        { t: new Date(stepMs).toISOString(), score: 0 },
                                        { t: new Date(endMs).toISOString(), score: t.score },
                                    ],
                                };
                            }).sort((a: any, b: any) => b.score - a.score),
                        });
                    })
                    .catch(() => { if (alive) setData(null); });
            })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, []);

    const teams = data?.teams ?? [];
    const hiddenNow = linesHidden || Boolean(data?.frozen);

    const { rows, startTime } = useMemo(() => {
        if (!teams.length) return { rows: [], startTime: 0 };
        const times = Array.from(new Set(teams.flatMap(t => t.points.map(p => p.t)))).sort();
        const start = new Date(times[0]).getTime();
        // carry each team's last known score forward so every line is continuous
        const cursor = new Map<string, number>();
        const rowsOut = times.map(t => {
            const row: Record<string, number | string> = { t, ts: new Date(t).getTime() };
            for (const team of teams) {
                const pts = team.points.filter(p => p.t <= t);
                if (pts.length) {
                    const last = pts[pts.length - 1].score;
                    cursor.set(team.id, last);
                }
                row[team.id] = cursor.get(team.id) ?? 0;
            }
            return row;
        });
        return { rows: rowsOut, startTime: start };
    }, [teams]);

    const formatTick = (value: number | string) => {
        const d = new Date(value as string);
        if (Number.isNaN(d.getTime())) return '';
        if (scale === 'clock') {
            return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        return `${Math.round((d.getTime() - startTime) / 60000)}m`;
    };

    const visibleTeams = teams.filter(t => !hidden.has(t.id));

    const download = (kind: 'csv' | 'json') => {
        if (!isAdmin) return;
        let blob: Blob;
        let name: string;
        if (kind === 'json') {
            blob = new Blob([JSON.stringify({ frozen: data?.frozen, frozen_at: data?.frozen_at, teams }, null, 2)], { type: 'application/json' });
            name = 'cumulative-scores.json';
        } else {
            const header = ['time', ...teams.map(t => t.name)].join(',');
            const lines = rows.map(r => [r.t, ...teams.map(t => r[t.id] ?? '')].join(','));
            blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv' });
            name = 'cumulative-scores.csv';
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
    };

    const toggleTeam = (id: string) => {
        setHidden(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const body = (
        <M3eCard variant="outlined" className={`m3e-card-tonal h-full ${className}`}>
            <div className="flex h-full flex-col p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">
                            <Icon name="show_chart" className="text-[16px]" /> Cumulative Scores
                        </h3>
                        <p className="mt-0.5 text-xs text-[var(--m3e-on-surface-variant)]">
                            {visibleTeams.length} of {teams.length} teams selected
                        </p>
                    </div>
                    <div className="flex items-center gap-1">
                        <M3eButton variant="text" size="small" onClick={() => setScale(s => s === 'clock' ? 'elapsed' : 'clock')}>
                            <Icon name="schedule" slot="icon" className="text-[16px]" />
                            {scale === 'clock' ? 'Clock time' : 'Elapsed'}
                        </M3eButton>
                        {isAdmin && (
                            <>
                                <M3eButton variant="text" size="small" onClick={() => download('csv')}>
                                    <Icon name="download" slot="icon" className="text-[16px]" /> CSV
                                </M3eButton>
                                <M3eButton variant="text" size="small" onClick={() => download('json')}>
                                    <Icon name="code" slot="icon" className="text-[16px]" /> JSON
                                </M3eButton>
                            </>
                        )}
                        <M3eButton variant="text" size="small" onClick={() => setFullscreen(f => !f)}>
                            <Icon name={fullscreen ? 'fullscreen_exit' : 'fullscreen'} slot="icon" className="text-[16px]" />
                            {fullscreen ? 'Exit' : 'Expand'}
                        </M3eButton>
                    </div>
                </div>

                {data?.frozen && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl bg-[var(--m3e-tertiary-container)] px-4 py-2.5 text-xs text-[var(--m3e-on-tertiary-container)]">
                        <Icon name="ac_unit" className="text-[16px]" />
                        Scoreboard frozen{data.frozen_at ? ` since ${new Date(data.frozen_at).toLocaleString()}` : ''} - scores stop updating.
                    </div>
                )}

                {teams.length > 0 && !hiddenNow && (
                    <div className="mb-3 flex flex-wrap gap-1.5">
                        {teams.map((t, i) => {
                            const off = hidden.has(t.id);
                            return (
                                <button
                                    key={t.id}
                                    onClick={() => toggleTeam(t.id)}
                                    className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${off
                                        ? 'bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)]'
                                        : 'bg-[var(--app-surface-1)] text-[var(--m3e-on-surface)]'}`}
                                >
                                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: off ? 'var(--m3e-outline)' : SERIES_COLORS[i % SERIES_COLORS.length] }} />
                                    {t.name}
                                </button>
                            );
                        })}
                    </div>
                )}

                {loading ? (
                    <div className="h-[280px] animate-pulse rounded-xl bg-[var(--app-surface-2)]" />
                ) : rows.length === 0 ? (
                    <div className="py-10 text-center">
                        <Icon name="show_chart" className="mx-auto mb-2 block text-[32px] text-[var(--m3e-outline-variant)]" />
                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">No solves yet</p>
                    </div>
                ) : (
                    <div className={`h-[280px] min-h-[160px] flex-auto ${fullscreen ? '!h-[70vh]' : ''}`}>
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                                <CartesianGrid stroke="var(--m3e-outline-variant)" strokeDasharray="3 6" vertical={false} />
                                <XAxis dataKey="t" tickFormatter={formatTick} tick={{ fontSize: 11, fill: 'var(--m3e-on-surface-variant)' }} stroke="var(--m3e-outline-variant)" minTickGap={32} />
                                <YAxis tick={{ fontSize: 11, fill: 'var(--m3e-on-surface-variant)' }} stroke="var(--m3e-outline-variant)" width={44} />
                                <Tooltip
                                    contentStyle={{ background: 'var(--m3e-surface)', border: '1px solid var(--m3e-outline-variant)', borderRadius: 12, fontSize: 12 }}
                                    labelFormatter={(v) => new Date(v as string).toLocaleString()}
                                />
                                {!hiddenNow && <Legend wrapperStyle={{ fontSize: 11 }} />}
                                {!hiddenNow && visibleTeams.map((t) => (
                                    <Line
                                        key={t.id}
                                        type="monotone"
                                        dataKey={t.id}
                                        name={t.name}
                                        stroke={SERIES_COLORS[teams.indexOf(t) % SERIES_COLORS.length]}
                                        strokeWidth={2}
                                        dot={false}
                                        activeDot={{ r: 4 }}
                                        animationDuration={600}
                                    />
                                ))}
                            </LineChart>
                        </ResponsiveContainer>
                        {hiddenNow && (
                            <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
                                {teams.map((t, i) => (
                                    <span key={t.id} className="flex items-center gap-1.5 text-[11px] text-[var(--m3e-on-surface-variant)]">
                                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                                        {t.name}
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </M3eCard>
    );

    if (!fullscreen) return body;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6" onClick={() => setFullscreen(false)}>
            <div className="w-full max-w-6xl" onClick={e => e.stopPropagation()}>
                {body}
            </div>
        </div>
    );
};

export default CumulativeScoresChart;
