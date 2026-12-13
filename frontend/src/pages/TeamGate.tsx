import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { motion, useReducedMotion } from 'framer-motion';
import { API, toast } from '../App';
import { Loading } from '@/components/Loading';
import CreativeBackground from '@/components/CreativeBackground';
import { M3eCard } from '@m3e/react/card';
import { M3eButton } from '@m3e/react/button';
import { M3eBadge } from '@m3e/react/badge';
import { M3eIconButton } from '@m3e/react/icon-button';
import { M3eCallout } from '@m3e/react/callout';
import { M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import type { CSSProperties } from 'react';
import SymbolIcon from '@/components/Icon';

const CODE_LENGTH = 6;

/**
 * Participant team gate.
 *
 * Standalone page (no app shell): a participant without a team is redirected
 * here by the router guard, joins with the code handed out at check-in, and
 * the page then refreshes the user and sends them to the dashboard.
 */
const TeamGate = ({ user, setUser, logout }) => {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const codeInputRef = useRef<HTMLInputElement>(null);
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
    setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH));
    setError('');
  };

  const handleJoin = async () => {
    if (code.length < CODE_LENGTH) {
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

  const copyCode = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Team code copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  if (loading) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-4">
        <CreativeBackground />
        <Loading label="Loading your team..." size={40} />
      </div>
    );
  }

  const entrance = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 24 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.45, ease: 'easeOut' as const },
      };

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center p-4 gap-6 overflow-hidden">
      <CreativeBackground />

      <div className="relative z-10 w-full max-w-md">
        <motion.div {...entrance}>
          <div className="mb-6 text-center">
            <motion.div
              className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)] shadow-lg"
              animate={reduce ? undefined : { y: [0, -4, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
            >
              <SymbolIcon name={team ? 'groups' : 'group_add'} className="text-[32px]" />
            </motion.div>
            <h1 className="text-3xl font-black tracking-tight text-[var(--m3e-on-surface)]">
              {team ? 'Your team' : 'Join your team'}
            </h1>
            <p className="mt-1 text-sm text-[var(--m3e-on-surface-variant)]">
              {team ? `Signed in as ${user?.name || user?.email}` : 'Enter the team code you received at check-in.'}
            </p>
          </div>

          {team ? (
            <M3eCard variant="filled" className="m3e-card-tonal backdrop-blur-xl">
              <div className="p-6 sm:p-8">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="truncate text-xl font-bold text-[var(--m3e-on-surface)]">{team.name}</h2>
                    <div className="mt-1 flex items-center gap-1">
                      <SymbolIcon name="key" className="text-[14px] text-[var(--m3e-on-surface-variant)]" />
                      <span className="font-mono text-sm tracking-widest text-[var(--m3e-on-surface-variant)]">{team.code}</span>
                      <M3eIconButton size="small" variant="standard" onClick={() => copyCode(team.code)} aria-label="Copy team code">
                        <SymbolIcon name="content_copy" />
                      </M3eIconButton>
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

                <div className="mt-5 space-y-1">
                  <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">
                    <SymbolIcon name="group" className="text-[14px]" /> Members
                  </div>
                  {members.map((member) => (
                    <div key={member.id} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--app-surface-1)] px-3 py-2 text-sm">
                      <span className="font-medium text-[var(--m3e-on-surface)]">{member.name}</span>
                      <span className="truncate text-xs text-[var(--m3e-on-surface-variant)]">{member.email}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-6">
                  <M3eButton variant="filled" onClick={() => navigate('/dashboard')}>
                    Continue to dashboard
                    <SymbolIcon name="arrow_forward" slot="icon" className="text-[16px]" />
                  </M3eButton>
                </div>
              </div>
            </M3eCard>
          ) : (
            <M3eCard variant="filled" className="m3e-card-tonal backdrop-blur-xl">
              <div className="p-6 sm:p-8">
                <label htmlFor="team-code" className="text-xs font-bold uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">
                  Team code
                </label>

                {/* Six visual slots over one invisible input: typing, paste and the
                    mobile keyboard all keep working, and the code stays a single value. */}
                <div
                  className="relative mt-2 cursor-text"
                  onClick={() => codeInputRef.current?.focus()}
                >
                  <input
                    ref={codeInputRef}
                    id="team-code"
                    value={code}
                    onChange={(event) => handleCodeChange(event.target.value)}
                    onKeyDown={(event) => event.key === 'Enter' && handleJoin()}
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Team code"
                    className="absolute inset-0 h-full w-full cursor-text opacity-0"
                  />
                  <div className="pointer-events-none flex gap-2">
                    {Array.from({ length: CODE_LENGTH }).map((_, index) => {
                      const filled = index < code.length;
                      const active = index === code.length;
                      return (
                        <div
                          key={index}
                          className={`flex h-14 flex-1 items-center justify-center rounded-xl border-2 font-mono text-xl font-bold uppercase transition-all duration-150 ${
                            filled
                              ? 'border-[var(--m3e-primary)] bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]'
                              : active
                                ? 'border-[var(--m3e-primary)] bg-[var(--app-surface-1)] text-[var(--m3e-on-surface)]'
                                : 'border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] text-[var(--m3e-on-surface)]'
                          }`}
                        >
                          {code[index] || ''}
                          {active && !reduce && (
                            <span className="ml-0.5 inline-block h-5 w-[2px] animate-pulse bg-[var(--m3e-primary)]" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {error && <p className="mt-3 text-sm font-medium text-[var(--m3e-error)]">{error}</p>}

                <div className="mt-5">
                  <M3eButton variant="filled" onClick={handleJoin} disabled={joining}>
                    {joining ? 'Joining...' : 'Join team'}
                  </M3eButton>
                </div>

                <M3eCallout variant="secondary" className="mt-4">
                  <SymbolIcon slot="icon" name="info" />
                  No team yet? Ask an organizer to assign you to one.
                </M3eCallout>
              </div>
            </M3eCard>
          )}

          <div className="mt-4 flex justify-center">
            <M3eButton variant="text" onClick={logout}>
              <SymbolIcon name="logout" slot="icon" className="text-[16px]" />
              Log out
            </M3eButton>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default TeamGate;
