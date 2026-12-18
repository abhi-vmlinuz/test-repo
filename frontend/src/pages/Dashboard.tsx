import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import Icon from '@/components/Icon';
import { M3eBadge } from '@m3e/react/badge';
import { Badge } from '@/components/M3eCompat';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/M3eCompat';
import { M3eCard } from '@m3e/react/card';
import { M3eCircularProgressIndicator, M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import Layout from '@/components/Layout';
import CumulativeScoresChart from '@/components/CumulativeScoresChart';
import TopTeamsCard from '@/components/TopTeamsCard';
import { Skeleton } from '@/components/Loading';

/** Eases a number from 0 to its target whenever it mounts or the target changes. */
function useAnimatedNumber(target: number, duration = 900) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(target * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

function AnimatedBar({ value, max, thickness = '6px' }: { value: number; max: number; thickness?: string }) {
  const pct = useAnimatedNumber(max > 0 ? (value / max) * 100 : 0);
  return (
    <M3eLinearProgressIndicator
      value={pct}
      max={100}
      style={{ '--m3e-linear-progress-indicator-thickness': thickness } as React.CSSProperties}
    />
  );
}


const DashboardSkeleton = () => (
  <div className="space-y-6">
    <div className="space-y-2">
      <Skeleton width={240} height={28} />
      <Skeleton width={340} height={14} />
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-2xl border border-[var(--m3e-outline-variant)]/30 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton width={36} height={36} />
            <Skeleton width={84} height={20} />
          </div>
          <Skeleton width="60%" height={12} />
          <Skeleton width="35%" height={26} />
        </div>
      ))}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="rounded-2xl border border-[var(--m3e-outline-variant)]/30 p-5 space-y-3">
          <Skeleton width="40%" height={16} />
          {[0, 1, 2, 3].map((j) => (
            <Skeleton key={j} height={12} />
          ))}
        </div>
      ))}
    </div>
  </div>
);

const Dashboard = ({ user, logout }) => {
  const isAdmin = ['admin', 'superadmin'].includes(user?.role);
  const [stats, setStats] = useState(null);
  const animatedProgress = useAnimatedNumber(
    stats && stats.total_challenges > 0 ? (stats.challenges_solved / stats.total_challenges) * 100 : 0
  );
  const animatedScore = useAnimatedNumber(stats?.total_score ?? 0);
  const animatedSolved = useAnimatedNumber(stats?.challenges_solved ?? 0);
  const [recentChallenges, setRecentChallenges] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      const [statsRes, categoriesRes, challengesRes] = await Promise.all([
        axios.get(`${API}/stats/me`),
        axios.get(`${API}/categories`),
        axios.get(`${API}/challenges`)
      ]);
      setStats(statsRes.data);
      setCategories(categoriesRes.data);
      setRecentChallenges(challengesRes.data.slice(0, 4));
    } catch (error) {
      toast.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };



  const getDifficultyStyle = (difficulty) => {
    switch (difficulty) {
      case 'easy': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'medium': return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'hard': return 'bg-red-100 text-red-800 border-red-200';
      default: return 'bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)] border-[var(--m3e-outline-variant)]/40';
    }
  };

  const getDifficultyBadgeStyle = (difficulty): React.CSSProperties => {
    const tones = {
      easy: ['#D7F5DC', '#0A5220'],
      medium: ['#FFF0CF', '#5C4300'],
      hard: ['#FFDAD6', '#8C1D18'],
    } as const;
    const [container, color] = tones[difficulty as keyof typeof tones] ?? ['#E8E8E5', '#46463F'];
    return { '--m3e-badge-container-color': container, '--m3e-badge-color': color } as React.CSSProperties;
  };

  const getSkillData = () => {
    if (!stats?.category_stats) return [];
    return stats.category_stats.map(cat => ({
      name: cat.category,
      value: cat.total > 0 ? Math.round((cat.solved / cat.total) * 100) : 0
    }));
  };
  const skillData = getSkillData();

  if (loading) {
    return (
      <Layout user={user} logout={logout}>
        <DashboardSkeleton />
      </Layout>
    );
  }

  return (
    <Layout user={user} logout={logout}>
      <div className="flex flex-col gap-4 lg:h-[calc(100dvh-5rem)] lg:overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-700">

        {/* Header Section */}
        <div className="flex flex-col md:flex-row justify-between items-end gap-4 border-b border-[var(--m3e-outline-variant)]/30 pb-4">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--m3e-on-surface)] tracking-tight">
              Welcome back, {user?.username}
            </h1>
            <p className="text-sm text-[var(--m3e-on-surface-variant)] mt-1">Overview of your security clearance and performance.</p>
          </div>

        </div>

        {/* content grid */}
        <div className="grid grid-cols-1 gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-4">

          {/* LEFT COLUMN (STATS & CONTENT) */}
          <div className="space-y-6 lg:col-span-3 lg:flex lg:min-h-0 lg:flex-col">

            {/* Main Stats Row */}
            {stats && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <M3eCard variant="outlined" className="m3e-card-tonal h-full">
                  <div className="flex h-full flex-col justify-between p-5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--app-surface-2)] text-[var(--accent)]">
                        <Icon name="emoji_events" className="text-[20px]" />
                      </span>
                      {stats.rank && (
                        <span className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide" style={{ backgroundColor: 'var(--warning-light)', color: 'var(--warning)' }}>
                          <Icon name="military_tech" className="text-[13px]" /> Rank #{stats.rank}
                        </span>
                      )}
                    </div>
                    <div className="mt-4">
                      <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Total Score</p>
                      <p className="mt-1 font-mono text-3xl font-bold tracking-tight text-[var(--m3e-on-surface)]">{Math.round(animatedScore)}</p>
                    </div>
                  </div>
                </M3eCard>

                <M3eCard variant="outlined" className="m3e-card-tonal h-full">
                  <div className="flex h-full flex-col justify-between p-5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--app-surface-2)] text-[var(--accent)]">
                        <Icon name="flag" className="text-[20px]" />
                      </span>
                      <span className="rounded-full bg-[var(--app-surface-2)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--m3e-on-surface-variant)]">
                        {stats.total_challenges} Total
                      </span>
                    </div>
                    <div className="mt-4">
                      <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Solved Challenges</p>
                      <p className="mt-1 font-mono text-3xl font-bold tracking-tight text-[var(--m3e-on-surface)]">{Math.round(animatedSolved)}</p>
                    </div>
                  </div>
                </M3eCard>

                <M3eCard variant="outlined" className="m3e-card-tonal h-full">
                  <div className="flex h-full flex-col justify-between p-5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--app-surface-2)] text-[var(--accent)]">
                        <Icon name="target" className="text-[20px]" />
                      </span>
                      <span className="font-mono text-xs font-semibold text-[var(--m3e-on-surface-variant)]">
                        {stats.challenges_solved}/{stats.total_challenges}
                      </span>
                    </div>
                    <div className="mt-4 flex items-center gap-4">
                      <div className="relative flex shrink-0 items-center justify-center">
                        <M3eCircularProgressIndicator
                          value={animatedProgress}
                          max={100}
                          style={{ '--m3e-circular-progress-indicator-size': '72px', width: '72px', height: '72px' } as React.CSSProperties}
                        />
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-base font-bold text-[var(--m3e-on-surface)]">
                          {Math.round(animatedProgress)}%
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Global Progress</p>
                        <p className="mt-1 text-xs leading-snug text-[var(--m3e-on-surface-variant)]">
                          {stats.challenges_solved} of {stats.total_challenges} challenges completed
                        </p>
                      </div>
                    </div>
                  </div>
                </M3eCard>
              </div>
            )}

            {/* Performance & Challenges Grid */}
            <div className="grid grid-cols-1 gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              {/* Cumulative team scores */}
              <CumulativeScoresChart isAdmin={isAdmin} className="h-full min-h-0" />

              {/* Available Deployments */}
              <M3eCard variant="outlined" className="m3e-card-tonal h-full">
                <div className="flex items-center justify-between px-6 py-4">
                  <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">
                    <Icon name="terminal" className="text-[16px]" /> Deployments
                  </h3>
                  <Link to="/challenges" className="group flex items-center gap-1 text-xs font-medium text-[var(--m3e-on-surface-variant)] transition-colors hover:text-[var(--m3e-on-surface)]">
                    View All <Icon name="arrow_forward" className="text-[12px] transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
                <div className="space-y-1 px-3 pb-3">
                  {recentChallenges.length > 0 ? recentChallenges.map(challenge => (
                    <div key={challenge.id} onClick={() => navigate(`/challenges/${challenge.id}`)} className="group flex cursor-pointer items-start justify-between gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-[var(--app-surface-1)]">
                      <div className="flex min-w-0 gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-surface-2)]">
                          {(() => {
                            const category = categories.find((c) => c.id === challenge.category_id);
                            const icon = category?.icon ?? 'shield';
                            return /^[a-z0-9_]+$/.test(icon) ? (
                              <Icon name={icon} className="text-[16px] text-[var(--m3e-on-surface-variant)] transition-colors group-hover:text-[var(--m3e-primary)]" />
                            ) : (
                              <span className="text-[15px] leading-none">{icon}</span>
                            );
                          })()}
                        </div>
                        <div className="min-w-0">
                          <h4 className="truncate text-sm font-semibold text-[var(--m3e-on-surface)] transition-colors group-hover:text-[var(--m3e-primary)]">{challenge.title}</h4>
                          <p className="mt-0.5 line-clamp-1 text-xs text-[var(--m3e-on-surface-variant)]">{challenge.description}</p>
                        </div>
                      </div>
                      <M3eBadge style={getDifficultyBadgeStyle(challenge.difficulty)} className="shrink-0 uppercase">
                        {challenge.difficulty}
                      </M3eBadge>
                    </div>
                  )) : (
                    <div className="px-3 py-8 text-center">
                      <Icon name="terminal" className="mx-auto mb-2 block text-[32px] text-[var(--m3e-outline-variant)]" />
                      <p className="text-sm text-[var(--m3e-on-surface-variant)]">No active deployments</p>
                    </div>
                  )}
                </div>
              </M3eCard>
            </div>

          </div>

          {/* RIGHT COLUMN (SIDEBAR WIDGETS) */}
          <div className="flex flex-col gap-4 lg:min-h-0">

            {/* Skill Matrix */}
            <M3eCard variant="outlined" className="m3e-card-tonal flex-1">
              <div className="flex items-center justify-between px-6 py-4">
                <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">Skill Category</h3>
                <Icon name="radar" className="text-[18px] text-[var(--m3e-on-surface-variant)]" />
              </div>
              <div className="px-6 pb-6">
                {skillData.length > 0 && skillData.some(s => s.value > 0) ? (
                  <div className="space-y-4">
                    {skillData.map((s) => (
                      <div key={s.name}>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--m3e-on-surface)]">{s.name}</span>
                          <span className="tabular-nums text-[var(--m3e-on-surface-variant)]">{s.value}%</span>
                        </div>
                        <AnimatedBar value={s.value} max={100} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-6 text-center">
                    <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--app-surface-2)]">
                      <Icon name="trending_up" className="text-[24px] text-[var(--m3e-outline)]" />
                    </div>
                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Solve challenges to generate your matrix</p>
                  </div>
                )}
              </div>
            </M3eCard>

            <TopTeamsCard className="flex-1" />

          </div>

        </div>
      </div>
    </Layout>
  );
};

export default Dashboard;
