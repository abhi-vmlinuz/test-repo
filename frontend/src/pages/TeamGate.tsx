import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API, toast } from '../App';
import { Loading } from '@/components/Loading';
import { M3eCard } from '@m3e/react/card';
import { M3eButton } from '@m3e/react/button';
import { M3eBadge } from '@m3e/react/badge';
import { M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import type { CSSProperties } from 'react';
import SymbolIcon from '@/components/Icon';

/**
 * Participant team gate.
 *
 * Standalone page (no app shell): a participant without a team is redirected
 * here by the router guard, joins with the code handed out at check-in, and
 * the page then refreshes the user and sends them to the dashboard.
 */
const TeamGate = ({ user, setUser, logout }) => {
  const navigate = useNavigate();
  const [team, setTeam] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchTeam();
  }, []);

  const fetchTeam = async () => {
    try {
      const response = await axios.get(`${API}/teams/me`);
      setTeam(response.data.team);
      setMembers(response.data.members || []);
    } catch {
      // A team-less user is allowed to reach this page; only surface real failures.
      setError('Could not load your team. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCodeChange = (value: string) => {
    // Codes are 6 chars from a no-ambiguity alphabet; keep the field forgiving.
    setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
    setError('');
  };

  const handleJoin = async () => {
    if (code.length < 6) {
      setError('Enter the 6-character team code.');
      return;
    }
    setJoining(true);
    setError('');
    try {
      await axios.post(`${API}/teams/join`, { code });
      const me = await axios.get(`${API}/auth/me`);
      setUser(me.data);
      toast.success('Joined your team');
      navigate('/dashboard');
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not join the team.');
    } finally {
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Loading label="Loading your team..." size={40} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 gap-6">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">{team ? 'Your team' : 'Join your team'}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {team ? `Signed in as ${user?.name || user?.email}` : 'Enter the team code you received at check-in.'}
          </p>
        </div>

        {team ? (
          <M3eCard variant="outlined" className="p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">{team.name}</h2>
                <div className="flex items-center gap-2 mt-1">
                  <SymbolIcon name="key" className="text-[14px] text-muted-foreground" />
                  <span className="font-mono text-sm tracking-widest">{team.code}</span>
                </div>
              </div>
              <M3eBadge>{members.length}/{team.max_members}</M3eBadge>
            </div>

            <div className="mt-5">
              <M3eLinearProgressIndicator
                value={members.length}
                max={team.max_members || 4}
                style={{ '--m3e-linear-progress-indicator-thickness': '8px' } as CSSProperties}
              />
            </div>

            <div className="mt-5 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                <SymbolIcon name="group" className="text-[14px]" /> Members
              </div>
              {members.map((member) => (
                <div key={member.id} className="flex items-center justify-between text-sm border-b border-border/60 py-1.5 last:border-0">
                  <span className="font-medium">{member.name}</span>
                  <span className="text-xs text-muted-foreground truncate max-w-[50%]">{member.email}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <M3eButton variant="filled" onClick={() => navigate('/dashboard')}>
                Continue to dashboard
                <SymbolIcon name="arrow_forward" slot="icon" className="text-[16px]" />
              </M3eButton>
            </div>
          </M3eCard>
        ) : (
          <M3eCard variant="outlined" className="p-6 sm:p-8">
            <label htmlFor="team-code" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Team code
            </label>
            <input
              id="team-code"
              value={code}
              onChange={(event) => handleCodeChange(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && handleJoin()}
              placeholder="K7MQ2X"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className="mt-2 w-full rounded-xl border border-border bg-transparent px-4 py-3 text-center font-mono text-2xl tracking-[0.35em] uppercase placeholder:text-muted-foreground/40 focus:outline-none focus:ring-2 focus:ring-primary"
            />

            {error && <p className="mt-3 text-sm font-medium text-destructive">{error}</p>}

            <div className="mt-5">
              <M3eButton variant="filled" onClick={handleJoin} disabled={joining} className="w-full">
                {joining ? 'Joining...' : 'Join team'}
              </M3eButton>
            </div>
            <p className="mt-4 text-xs text-muted-foreground text-center">
              No team yet? Ask an organizer to assign you to one.
            </p>
          </M3eCard>
        )}

        <div className="mt-4 flex justify-center">
          <M3eButton variant="text" onClick={logout}>
            <SymbolIcon name="logout" slot="icon" className="text-[16px]" />
            Log out
          </M3eButton>
        </div>
      </div>
    </div>
  );
};

export default TeamGate;
