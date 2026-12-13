import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { API } from '../App';
import Icon from '@/components/Icon';
import { M3eCard } from '@m3e/react/card';

type Team = { id: string; name: string; rank: number; score: number };

/** Compact top-5 team standings, fills the dashboard sidebar under Skill Category. */
const TopTeamsCard = ({ className = '' }: { className?: string }) => {
    const [teams, setTeams] = useState<Team[]>([]);

    useEffect(() => {
        axios.get(`${API}/leaderboard/teams`)
            .then(res => setTeams((res.data?.teams ?? []).slice(0, 5)))
            .catch(() => setTeams([]));
    }, []);

    return (
        <M3eCard variant="outlined" className={`m3e-card-tonal h-full ${className}`}>
            <div className="flex h-full flex-col p-6">
                <div className="mb-3 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">
                        <Icon name="emoji_events" className="text-[16px]" /> Top Teams
                    </h3>
                    <Link to="/leaderboard" className="text-xs font-medium text-[var(--m3e-on-surface-variant)] transition-colors hover:text-[var(--m3e-on-surface)]">
                        View all
                    </Link>
                </div>
                {teams.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center py-4 text-center">
                        <Icon name="groups" className="mb-2 text-[28px] text-[var(--m3e-outline-variant)]" />
                        <p className="text-xs text-[var(--m3e-on-surface-variant)]">No teams on the board yet</p>
                    </div>
                ) : (
                    <div className="space-y-1">
                        {teams.map((team) => (
                            <div key={team.id} className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-[var(--app-surface-1)]">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${team.rank === 1 ? 'bg-amber-100 text-amber-700' : 'bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)]'}`}>
                                        {team.rank}
                                    </span>
                                    <span className="truncate text-sm font-medium text-[var(--m3e-on-surface)]">{team.name}</span>
                                </div>
                                <span className="font-mono text-xs font-bold text-[var(--m3e-on-surface)]">{team.score}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </M3eCard>
    );
};

export default TopTeamsCard;
