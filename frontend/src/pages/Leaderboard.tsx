import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import Layout from '@/components/Layout';
import { LoadingScreen } from '@/components/Loading';
import SymbolIcon from '@/components/Icon';
import { M3eBadge } from '@m3e/react/badge';
import { M3eCard } from '@m3e/react/card';
import CumulativeScoresChart from '@/components/CumulativeScoresChart';

// Shapes from the teams API (backend/server.py, D-012).
type Member = { id: string; name: string; score: number; solved: number };
type Team = {
  rank: number;
  id: string;
  name: string;
  score: number;
  solved: number;
  last_solve: string | null;
  members: Member[];
};
type Board = { frozen: boolean; frozen_at: string | null; teams: Team[] };
type Stats = {
  frozen: boolean;
  frozen_at: string | null;
  active_teams: number;
  total_solves: number;
  first_bloods: number;
  category_solves: { category: string; solves: number }[];
};

const POLL_MS = 10000;

// Stable pastel per team, so a team keeps its color between refreshes.
const TEAM_COLORS = [
  { bg: '#E3F0FF', fg: '#0B4A8F' },
  { bg: '#E7F0E7', fg: '#33452F' },
  { bg: '#FFE7A8', fg: '#6B4E00' },
  { bg: '#FFDAD6', fg: '#8C1D18' },
  { bg: '#F3E8FF', fg: '#5B21B6' },
  { bg: '#D7F5DC', fg: '#0A5220' },
  { bg: '#FFEBE0', fg: '#7A3A00' },
  { bg: '#E0F2F1', fg: '#004D40' },
];

const teamColor = (id: string) => {
  const hash = [...(id || '')].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return TEAM_COLORS[hash % TEAM_COLORS.length];
};

const formatScore = (score: number) => `${(score || 0).toLocaleString()} pts`;

const formatTime = (iso: string | null) => {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const RANK_STYLE = [
  { border: '#D4AF37', bg: 'rgba(212, 175, 55, 0.14)' },
  { border: '#9CA3AF', bg: 'rgba(156, 163, 175, 0.10)' },
  { border: '#B08D57', bg: 'rgba(176, 141, 87, 0.10)' },
];

const StatTile = ({ label, value }: { label: string; value: string | number }) => (
  <M3eCard variant="outlined" className="m3e-card-tonal px-5 py-4">
    <div className="text-xs font-medium text-[var(--m3e-on-surface-variant)]">{label}</div>
    <div className="mt-1 text-3xl font-semibold tracking-tight text-[var(--m3e-on-surface)]">
      {typeof value === 'number' ? value.toLocaleString() : value}
    </div>
  </M3eCard>
);

const Leaderboard = ({ user, logout }) => {
  const [board, setBoard] = useState<Board>({ frozen: false, frozen_at: null, teams: [] });
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchBoard = useCallback(async (silent = false) => {
    const [teamsRes, statsRes] = await Promise.allSettled([
      axios.get(`${API}/leaderboard/teams`),
      axios.get(`${API}/leaderboard/stats`),
    ]);
    if (teamsRes.status === 'fulfilled') {
      setBoard(teamsRes.value.data);
    } else if (!silent) {
      toast.error('Failed to load the scoreboard');
    }
    if (statsRes.status === 'fulfilled') {
      setStats(statsRes.value.data);
    }
    setLastUpdated(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchBoard();
    const timer = setInterval(() => fetchBoard(true), POLL_MS);
    return () => clearInterval(timer);
  }, [fetchBoard]);

  const toggleExpanded = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const filteredTeams = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return board.teams;
    return board.teams.filter(
      (team) =>
        team.name.toLowerCase().includes(query) ||
        team.members.some((member) => member.name.toLowerCase().includes(query)),
    );
  }, [board.teams, search]);

  if (loading) {
    return <LoadingScreen label="Loading the scoreboard..." />;
  }

  return (
    <Layout user={user} logout={logout}>
      <div className="space-y-6 pb-10">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--m3e-on-surface)]">Live Scoreboard</h1>
          <p className="mt-1 text-sm text-[var(--m3e-on-surface-variant)]">
            Ranked team standings, live solves and event metrics.
            {lastUpdated && (
              <span className="ml-2 text-[var(--m3e-on-surface-variant)]">
                Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · refreshes every {POLL_MS / 1000}s
              </span>
            )}
          </p>
        </div>

        {/* Frozen notice: the board stops counting new solves until it is unfrozen. */}
        {board.frozen && (
          <div className="flex items-center gap-3 rounded-xl bg-[var(--m3e-tertiary-container)] px-4 py-3 text-[var(--m3e-on-tertiary-container)]">
            <SymbolIcon name="ac_unit" className="text-[20px]" />
            <div className="text-sm">
              <span className="font-semibold">Scoreboard frozen</span>
              {board.frozen_at ? ` at ${formatTime(board.frozen_at)}` : ''} - final results may
              differ from the standings below.
            </div>
          </div>
        )}

        {/* Stats */}
        {stats && !board.frozen && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatTile label="Active Teams" value={stats.active_teams} />
              <StatTile label="Total Solves" value={stats.total_solves} />
              <StatTile label="First Bloods" value={stats.first_bloods} />
            </div>
            {stats.category_solves.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {stats.category_solves.map((cat) => (
                  <span
                    key={cat.category}
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] px-3 py-1 text-xs text-[var(--m3e-on-surface-variant)]"
                  >
                    {cat.category}
                    <span className="font-mono font-semibold text-[var(--m3e-on-surface)]">{cat.solves}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Cumulative team scores */}
        {!board.frozen && <CumulativeScoresChart isAdmin={['admin', 'superadmin'].includes(user?.role)} />}

        {/* Search is meaningless while everything is hidden */}
        {!board.frozen && (
        <div className="relative">
          <SymbolIcon
            name="search"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[20px] text-[var(--m3e-on-surface-variant)]"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search teams or members"
            className="h-12 w-full rounded-full border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] pl-12 pr-4 text-sm text-[var(--m3e-on-surface)] shadow-sm placeholder:text-[var(--m3e-on-surface-variant)] focus:border-[var(--m3e-outline-variant)] focus:outline-none"
          />
        </div>

        )}

        {/* Standings */}
        <div className="overflow-hidden rounded-2xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--m3e-outline-variant)]/30 text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">
                <th className="w-16 px-4 py-3">Rank</th>
                <th className="px-4 py-3">Team</th>
                <th className="hidden px-4 py-3 text-center sm:table-cell">Members</th>
                <th className="hidden px-4 py-3 text-center md:table-cell">Solves</th>
                <th className="hidden px-4 py-3 text-right md:table-cell">Last solve</th>
                <th className="px-4 py-3 text-right">Score</th>
              </tr>
            </thead>
            <tbody>
              {filteredTeams.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-16 text-center text-[var(--m3e-on-surface-variant)]">
                    {search ? 'No team matches your search' : 'No teams yet'}
                  </td>
                </tr>
              )}
              {board.frozen ? (
                <tr>
                  <td colSpan={6} className="px-4 py-16 text-center text-[var(--m3e-on-surface-variant)]">
                    Standings are hidden while the scoreboard is frozen.
                  </td>
                </tr>
              ) : filteredTeams.map((team) => {
                const isMine = user?.team_id && team.id === user.team_id;
                const style = RANK_STYLE[team.rank - 1];
                const color = teamColor(team.id);
                const isOpen = Boolean(expanded[team.id]);
                return (
                  <Fragment key={team.id}>
                    <tr
                      key={team.id}
                      onClick={() => toggleExpanded(team.id)}
                      className={`cursor-pointer border-b border-[var(--m3e-outline-variant)]/30 transition-colors hover:bg-[var(--app-surface-1)] ${isMine ? 'bg-blue-50/40' : ''}`}
                      style={style ? { backgroundColor: style.bg } : undefined}
                    >
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2">
                          {style && (
                            <span className="inline-block h-6 w-1 rounded-full" style={{ backgroundColor: style.border }} />
                          )}
                          <span className="font-mono font-semibold text-[var(--m3e-on-surface-variant)]">{board.frozen ? '–' : team.rank}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 text-xs font-semibold"
                            style={{ backgroundColor: color.bg, color: color.fg }}
                          >
                            {team.name}
                          </span>
                          {isMine && (
                            <M3eBadge
                              style={{
                                '--m3e-badge-container-color': '#DDE7FF',
                                '--m3e-badge-color': '#0B3A8F',
                              } as CSSProperties}
                            >
                              YOU
                            </M3eBadge>
                          )}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 text-center text-[var(--m3e-on-surface-variant)] sm:table-cell">{team.members.length}</td>
                      <td className="hidden px-4 py-3 text-center text-[var(--m3e-on-surface-variant)] md:table-cell">{team.solved}</td>
                      <td className="hidden px-4 py-3 text-right font-mono text-xs text-[var(--m3e-on-surface-variant)] md:table-cell">
                        {formatTime(team.last_solve)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[var(--m3e-on-surface)]">{formatScore(team.score)}</td>
                    </tr>
                    {isOpen && (
                      <tr key={`${team.id}-members`} className="border-b border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]/50">
                        <td />
                        <td colSpan={5} className="px-4 py-3">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--m3e-on-surface-variant)] mb-2">
                            Members
                          </div>
                          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                            {team.members.map((member) => (
                              <div
                                key={member.id}
                                className="flex items-center justify-between rounded-lg border border-[var(--m3e-outline-variant)]/30 bg-[var(--m3e-surface)] px-3 py-1.5"
                              >
                                <span className="truncate text-[var(--m3e-on-surface)]">{member.name}</span>
                                <span className="ml-2 shrink-0 font-mono text-xs text-[var(--m3e-on-surface-variant)]">
                                  {formatScore(member.score)} · {member.solved}✓
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="text-center text-xs text-[var(--m3e-on-surface-variant)]">
          Click a team to see each member's score. Ties are broken by who reached the score first.
        </p>
      </div>
    </Layout>
  );
};

export default Leaderboard;
