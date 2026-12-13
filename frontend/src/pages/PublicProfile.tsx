
import { useState, useEffect } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { API, toast } from '../App';
import Layout from '@/components/Layout';
import { LoadingScreen } from '@/components/Loading';
import { M3eCard } from '@m3e/react/card';
import { M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import { Badge } from '@/components/M3eCompat';
import SymbolIcon from '@/components/Icon';
import { Globe, Shield, Zap, Github, Twitter, Linkedin, MapPin } from '@/components/MaterialIcons';
import { motion } from 'framer-motion';

import { M3eTooltip } from '@m3e/react/tooltip';

const PublicProfile = ({ user, logout }) => {
    const { userId } = useParams();
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        fetchProfile();
    }, [userId]);

    const fetchProfile = async () => {
        setLoading(true);
        setError(false);
        try {
            const response = await axios.get(`${API}/profile/${userId}`);
            setProfile(response.data);
        } catch (error) {
            console.error('Failed to load profile:', error);
            setError(true);
            toast.error('User not found or profile is private');
        } finally {
            setLoading(false);
        }
    };

    // Activity Calendar Component
    const ActivityCalendar = ({ data }) => {
        const today = new Date();
        // Generate dates for the last 365 days
        const dates = [];
        for (let i = 364; i >= 0; i--) {
            const date = new Date(today);
            date.setDate(date.getDate() - i);
            dates.push(date.toISOString().split('T')[0]);
        }

        const getColor = (count) => {
            if (!count) return 'bg-[var(--app-surface-2)]'; // 0
            if (count === 1) return 'bg-emerald-200'; // 1
            if (count <= 3) return 'bg-emerald-300'; // 2-3
            if (count <= 6) return 'bg-emerald-400'; // 4-6
            return 'bg-emerald-500'; // 7+
        };

        return (
            <div className="w-full overflow-x-auto pb-2 border-t border-[var(--m3e-outline-variant)]/30 pt-6 mt-4 scrollbar-hide touch-pan-x">
                    <div className="flex gap-1 min-w-max pb-4 px-1">
                        {Array.from({ length: 53 }).map((_, weekIndex) => (
                            <div key={weekIndex} className="grid grid-rows-7 gap-1">
                                {Array.from({ length: 7 }).map((_, dayIndex) => {
                                    const dateIndex = weekIndex * 7 + dayIndex;
                                    if (dateIndex >= dates.length) return null;
                                    const date = dates[dateIndex];
                                    const count = data[date] || 0;

                                    return (
                                        <div key={date}>
                                            <div
                                                id={`public-activity-${date}`}
                                                className={`w-3.5 h-3.5 rounded-[2px] cursor-pointer transition-colors ${getColor(count)}`}
                                            ></div>
                                            <M3eTooltip {...({ for: `public-activity-${date}` } as any)} position="above">
                                                <div>
                                                    <div className="text-[10px] font-mono opacity-50 mb-0.5">{date}</div>
                                                    <div>{count} {count === 1 ? 'completion' : 'completions'}</div>
                                                </div>
                                            </M3eTooltip>
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                    <div className="flex items-center gap-2 mt-4 text-[10px] text-[var(--m3e-on-surface-variant)] justify-end uppercase tracking-widest font-bold">
                        <span>Less</span>
                        <div className="w-3 h-3 bg-[var(--app-surface-2)] rounded-[2px]"></div>
                        <div className="w-3 h-3 bg-emerald-200 rounded-[2px]"></div>
                        <div className="w-3 h-3 bg-emerald-300 rounded-[2px]"></div>
                        <div className="w-3 h-3 bg-emerald-400 rounded-[2px]"></div>
                        <div className="w-3 h-3 bg-emerald-500 rounded-[2px]"></div>
                        <span>More</span>
                    </div>
                </div>
        );
    };

    if (loading) {
        return (
            <LoadingScreen label="Loading Profile..." />
        );
    }

    if (error || !profile) {
        return (
            <Layout user={user} logout={logout}>
                <div className="flex flex-col items-center justify-center min-h-[60vh] text-center max-w-md mx-auto">
                    <SymbolIcon name="person" className="text-[64px] text-[var(--m3e-on-surface)]/0.2 mb-4" />
                    <h2 className="text-xl font-bold text-[var(--m3e-on-surface)] mb-2">User Not Found</h2>
                    <p className="text-[var(--m3e-on-surface-variant)] mb-6">The user profile you are looking for does not exist or may have been removed.</p>
                    <button
                        onClick={() => navigate('/leaderboard')}
                        className="px-6 py-2 bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] rounded-lg font-bold hover:bg-black transition-colors"
                    >
                        Back to Leaderboard
                    </button>
                </div>
            </Layout>
        )
    }

    const socialIcons = {
        github: Github,
        twitter: Twitter,
        linkedin: Linkedin,
        website: Globe,
        instagram: null  // Will use img tag instead
    };

    return (
        <Layout user={user} logout={logout}>
            <div className="max-w-6xl mx-auto space-y-6 sm:space-y-8 px-4 pb-8 w-full overflow-x-hidden">
                {/* Navigation */}
                <button
                    onClick={() => navigate(-1)}
                    className="flex items-center gap-2 text-sm font-medium text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] transition-colors"
                >
                    <SymbolIcon name="arrow_back" className="text-[16px]" />
                    Back
                </button>

                {/* Profile Header */}
                <M3eCard variant="outlined" className="overflow-hidden p-4 sm:p-8 relative">
                    <div className="absolute top-0 left-0 w-full h-24 sm:h-32 bg-gradient-to-r from-[var(--m3e-inverse-on-surface)]/0.9 via-[var(--m3e-inverse-on-surface)]/0.8 to-[var(--m3e-inverse-on-surface)]/0.9"></div>

                    <div className="relative flex flex-col md:flex-row items-center md:items-end gap-4 sm:gap-6 pt-10 sm:pt-16 -mb-2">
                        {/* Avatar */}
                        <div className="relative">
                            {profile.avatar_url ? (
                                <img
                                    src={profile.avatar_url}
                                    alt={profile.username}
                                    className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl border-4 border-white shadow-lg object-cover bg-[var(--m3e-surface)]"
                                />
                            ) : (
                                <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl border-4 border-white shadow-lg bg-[var(--m3e-inverse-surface)] flex items-center justify-center text-2xl sm:text-4xl font-bold text-[var(--m3e-inverse-on-surface)]">
                                    {profile.username.substring(0, 2).toUpperCase()}
                                </div>
                            )}
                        </div>

                        {/* Info */}
                        <div className="flex-1 mb-2 text-center md:text-left">
                            <h1 className="text-2xl sm:text-3xl font-black text-[var(--m3e-on-surface)] tracking-tight truncate max-w-full px-2">{profile.username}</h1>
                            <p className="text-[var(--m3e-on-surface-variant)] font-medium flex items-center justify-center md:justify-start gap-2 text-sm">
                                User joined {profile.member_since}
                            </p>
                        </div>

                        {/* Stats Cards */}
                        <div className="flex gap-3 sm:gap-4 mb-2">
                            <div className="text-center px-4 sm:px-6 py-2 sm:py-3 bg-[var(--app-surface-1)] rounded-xl border border-[var(--m3e-outline-variant)]/30 min-w-[80px]">
                                <div className="text-[10px] sm:text-sm text-[var(--m3e-on-surface-variant)] font-bold uppercase tracking-wider mb-0.5 sm:mb-1">Rank</div>
                                <div className="text-lg sm:text-2xl font-black text-[var(--m3e-on-surface)] font-mono">#{profile.rank}</div>
                            </div>
                            <div className="text-center px-4 sm:px-6 py-2 sm:py-3 bg-[var(--app-surface-1)] rounded-xl border border-[var(--m3e-outline-variant)]/30 min-w-[80px]">
                                <div className="text-[10px] sm:text-sm text-[var(--m3e-on-surface-variant)] font-bold uppercase tracking-wider mb-0.5 sm:mb-1">Score</div>
                                <div className="text-lg sm:text-2xl font-black text-[var(--m3e-on-surface)] font-mono">{profile.score.toLocaleString()}</div>
                            </div>
                        </div>
                    </div>

                    {/* Bio & Links */}
                    <div className="mt-8 grid md:grid-cols-3 gap-8">
                        <div className="md:col-span-2 space-y-4">
                            {profile.bio ? (
                                <p className="text-[var(--m3e-on-surface-variant)] leading-relaxed text-lg">{profile.bio}</p>
                            ) : (
                                <p className="text-[var(--m3e-on-surface-variant)] italic">No bio available.</p>
                            )}
                        </div>

                        <div className="flex items-center gap-2 justify-end">
                            {profile.social_links && Object.entries(profile.social_links).map(([platform, url]) => {
                                if (!url) return null;
                                const Icon = socialIcons[platform];
                                return (
                                    <a
                                        key={platform}
                                        href={url as string}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-2 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-3)] transition-colors"
                                        title={platform.charAt(0).toUpperCase() + platform.slice(1)}
                                    >
                                        {platform === 'instagram' ? (
                                            <img src="/instagram-mono.svg" className="w-5 h-5 opacity-70" alt="Instagram" />
                                        ) : platform === 'github' ? (
                                            <img src="/github-mark.svg" className="w-5 h-5 opacity-70" alt="GitHub" />
                                        ) : platform === 'linkedin' ? (
                                            <img src="/linkedin-mono.svg" className="w-5 h-5 opacity-70" alt="LinkedIn" />
                                        ) : platform === 'twitter' ? (
                                            <img src="/x.svg" className="w-5 h-5 opacity-70" alt="X" />
                                        ) : Icon ? (
                                            <Icon className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                        ) : (
                                            <SymbolIcon name="public" className="text-[20px] text-[var(--m3e-on-surface-variant)]" />
                                        )}
                                    </a>
                                );
                            })}
                        </div>
                    </div>
                </M3eCard>

                {/* Content Grid */}
                <div className="flex flex-col lg:grid lg:grid-cols-3 gap-6 sm:gap-8 w-full">

                    {/* Left Col: Activity & Achievements */}
                    <div className="lg:col-span-2 space-y-6 sm:space-y-8 w-full overflow-hidden">
                        {/* Activity Calendar */}
                        <M3eCard variant="outlined" className="p-4 sm:p-6 w-full">
                            <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 flex items-center gap-2">
                                <SymbolIcon name="calendar_month" className="text-[20px] text-[var(--m3e-on-surface-variant)]" />
                                Activity Log
                            </h3>
                            <ActivityCalendar data={profile.activity} />
                        </M3eCard>

                        {/* Achievements */}
                        <M3eCard variant="outlined" className="p-4 sm:p-6 w-full max-w-full overflow-hidden">
                            <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 flex items-center gap-2">
                                <SymbolIcon name="emoji_events" className="text-[20px] text-yellow-500" />
                                Achievements
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                {profile.achievements.map((achievement, idx) => (
                                    <div
                                        key={idx}
                                        className={`flex items-start gap-3 p-3 sm:p-4 rounded-xl border transition-all ${achievement.earned
                                            ? 'bg-[var(--m3e-inverse-surface)] border-[var(--m3e-on-surface)]/0.9 text-[var(--m3e-inverse-on-surface)]'
                                            : 'bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/30 text-[var(--m3e-on-surface-variant)] grayscale opacity-50'
                                            }`}
                                    >
                                        <div className={`p-1.5 sm:p-2 rounded-lg ${achievement.earned ? 'bg-[var(--m3e-surface)]/10' : 'bg-[var(--app-surface-3)]'}`}>
                                            <SymbolIcon name="military_tech" className="text-[16px]" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="font-bold text-xs sm:text-sm truncate">{achievement.name}</div>
                                            <div className="text-[10px] sm:text-xs opacity-70 mt-0.5 sm:mt-1 line-clamp-2">{achievement.description}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </M3eCard>
                    </div>

                    {/* Right Col: Stats Breakdown */}
                    <div className="flex flex-col space-y-6 sm:space-y-8 w-full max-w-full overflow-hidden">
                        {/* Category Progress */}
                        <M3eCard variant="outlined" className="p-4 sm:p-6 w-full max-w-full">
                            <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 flex items-center gap-2">
                                <SymbolIcon name="target" className="text-[20px] text-red-500" />
                                Skill Breakdown
                            </h3>
                            <div className="space-y-5">
                                {profile.category_stats.map((cat, idx) => {
                                    const percentage = cat.total > 0 ? (cat.solved / cat.total) * 100 : 0;
                                    return (
                                        <div key={idx}>
                                            <div className="flex justify-between items-center mb-1.5">
                                                <span className="text-sm font-bold text-[var(--m3e-on-surface)]">{cat.category}</span>
                                                <span className="text-xs font-mono text-[var(--m3e-on-surface-variant)]">{cat.solved}/{cat.total}</span>
                                            </div>
                                            <M3eLinearProgressIndicator
                                                value={percentage}
                                                max={100}
                                                style={{ '--m3e-linear-progress-indicator-thickness': '8px' } as CSSProperties}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        </M3eCard>

                        {/* Overall Completion */}
                        <div className="bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] rounded-2xl shadow-xl p-6 sm:p-8 text-center relative overflow-hidden w-full">
                            <div className="absolute top-0 right-0 w-32 h-32 bg-[var(--m3e-surface)]/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>

                            <div className="relative z-10">
                                <div className="text-4xl sm:text-5xl font-black font-mono mb-2">{profile.completion_percentage}%</div>
                                <div className="text-[10px] sm:text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-widest mb-4 sm:mb-6">Platform Completion</div>

                                <div className="flex justify-center gap-3 sm:gap-4 text-xs sm:text-sm font-medium text-[var(--m3e-on-surface-variant)]">
                                    <div>
                                        <span className="text-[var(--m3e-inverse-on-surface)] font-bold block text-lg">{profile.challenges_solved}</span>
                                        Solved
                                    </div>
                                    <div className="w-px bg-[var(--m3e-surface)]/10"></div>
                                    <div>
                                        <span className="text-[var(--m3e-inverse-on-surface)] font-bold block text-lg">{profile.score}</span>
                                        Points
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                </div>
            </div>
        </Layout >
    );
};

export default PublicProfile;
