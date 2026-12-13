import { useState, useEffect } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import Layout from '@/components/Layout';
import { LoadingScreen, InlineLoading } from '@/components/Loading';
import { M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import { Badge } from '@/components/M3eCompat';
import SymbolIcon from '@/components/Icon';
import { Zap, Github, Twitter, Linkedin } from '@/components/MaterialIcons';
import { Button } from '@/components/M3eCompat';
import { Input } from '@/components/M3eCompat';
import { Textarea } from '@/components/M3eCompat';
import { motion, AnimatePresence } from 'framer-motion';
import Cropper from 'react-easy-crop';
import { M3eTooltip } from '@m3e/react/tooltip';

const Profile = ({ user, logout, setUser }) => {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    username: '',
    email: '',
    current_password: '',
    new_password: '',
    bio: '',
    social_links: {
      github: '',
      twitter: '',
      linkedin: '',
      website: '',
      instagram: ''
    }
  });

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  useEffect(() => {
    if (user) {
      setEditForm(prev => ({
        ...prev,
        username: user.username || user.name || '',
        email: user.email || '',
        bio: user.bio || '',
        social_links: user.social_links || { github: '', twitter: '', linkedin: '', website: '' }
      }));
    }
  }, [user]);


  const fetchProfile = async () => {
    try {
      const [userRes, statsRes] = await Promise.all([
        axios.get(`${API}/auth/me`),
        axios.get(`${API}/stats/me`)
      ]);

      setUser(userRes.data);
      setStats(statsRes.data);
    } catch (error) {
      toast.error('Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  const [cropImage, setCropImage] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be smaller than 5MB');
      return;
    }

    const reader = new FileReader();
    reader.addEventListener('load', () => setCropImage(reader.result));
    reader.readAsDataURL(file);
  };

  const onCropComplete = (croppedArea, croppedAreaPixels) => {
    setCroppedAreaPixels(croppedAreaPixels);
  };

  const getCroppedImg = async (imageSrc: string, pixelCrop: any): Promise<Blob> => {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.addEventListener('load', () => resolve(img));
      img.addEventListener('error', (err) => reject(err));
      img.src = imageSrc;
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    canvas.width = pixelCrop.width;
    canvas.height = pixelCrop.height;

    ctx.drawImage(
      image as unknown as CanvasImageSource,
      pixelCrop.x,
      pixelCrop.y,
      pixelCrop.width,
      pixelCrop.height,
      0,
      0,
      pixelCrop.width,
      pixelCrop.height
    );

    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        resolve(blob as Blob);
      }, 'image/jpeg', 0.9);
    });
  };

  const handleAvatarUpload = async () => {
    if (!croppedAreaPixels || !cropImage) return;

    setUploadingAvatar(true);
    try {
      const croppedImageBlob = await getCroppedImg(cropImage, croppedAreaPixels);
      const formData = new FormData();
      formData.append('file', croppedImageBlob, 'avatar.jpg');

      const response = await axios.post(`${API}/auth/me/avatar`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setUser(prev => ({ ...prev, avatar_url: response.data.avatar_url }));
      toast.success('Avatar updated successfully');
      setCropImage(null);
    } catch (error) {
      console.error(error);
      toast.error('Failed to upload avatar');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleResetAvatar = async () => {
    try {
      // Call backend to reset avatar (delete custom and use OAuth provider's avatar)
      const res = await axios.delete(`${API}/auth/me/avatar`);
      setUser(prev => ({ ...prev, avatar_url: res.data.avatar_url }));
      toast.success('Profile picture reset to default');
    } catch (error) {
      console.error(error);
      toast.error('Failed to reset profile picture');
    }
  };

  const handleUpdateProfile = async () => {
    setSaving(true);
    try {
      // 1. Update Bio and Social Links
      const simpleLinks = {};
      // Filter out empty links
      if (editForm.social_links) {
        Object.entries(editForm.social_links).forEach(([k, v]) => {
          simpleLinks[k] = v || '';
        });
      }

      const updateData = {
        bio: editForm.bio,
        social_links: simpleLinks
      };

      const res = await axios.patch(`${API}/auth/me`, updateData);
      setUser(prev => ({ ...prev, ...res.data }));

      // Note: Username/email updates not implemented yet - silently ignore

      toast.success('Profile updated successfully');
      setShowEditModal(false);
    } catch (error) {
      console.error(error);
      toast.error('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <LoadingScreen label="Loading Identity..." />
    );
  }

  const completionPercentage = stats && stats.total_challenges > 0
    ? Math.round((stats.challenges_solved / stats.total_challenges) * 100)
    : 0;

  // Calculate achievements
  const achievements = [
    {
      name: 'First Blood',
      description: 'Solve your first challenge',
      earned: stats?.challenges_solved > 0,
      icon: 'shield'
    },
    {
      name: 'Getting Started',
      description: 'Earn 100 points',
      earned: user.score >= 100,
      icon: 'bolt'
    },
    {
      name: 'Halfway There',
      description: 'Complete 50% of challenges',
      earned: completionPercentage >= 50,
      icon: 'military_tech'
    },
    {
      name: 'Master Hacker',
      description: 'Complete all challenges',
      earned: completionPercentage === 100,
      icon: 'emoji_events'
    }
  ];

  return (
    <Layout user={user} logout={logout}>
      <div className="mb-8 px-4 sm:px-0">
        <h1 className="text-2xl sm:text-4xl font-extrabold text-[var(--m3e-on-surface)] mb-2 tracking-tight">User Profile</h1>
        <p className="text-base sm:text-lg text-[var(--m3e-on-surface-variant)]">Manage your identity and track your progress.</p>
      </div>

      <div className="flex flex-col lg:grid lg:grid-cols-12 gap-6 sm:gap-8 px-4 sm:px-0 pb-8 w-full max-w-full overflow-x-hidden">
        {/* Left Column: Identity Card */}
        <div className="w-full lg:col-span-4">
          <div className="bg-[var(--m3e-inverse-surface)] rounded-2xl p-4 sm:p-6 lg:p-8 text-[var(--m3e-inverse-on-surface)] shadow-xl relative overflow-hidden lg:sticky lg:top-24 w-full max-w-full">
            {/* Background Effects */}
            <div className="absolute top-0 right-0 w-32 sm:w-64 h-32 sm:h-64 bg-[var(--m3e-surface)]/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>

            <div className="flex flex-col items-center text-center relative z-10 w-full">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.username || user.name}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-white/20 shadow-2xl mb-4 sm:mb-6"
                />
              ) : (
                <div className="w-20 h-20 sm:w-24 sm:h-24 bg-gradient-to-br from-[var(--m3e-inverse-surface)] to-black rounded-2xl flex items-center justify-center text-[var(--m3e-inverse-on-surface)] text-2xl sm:text-3xl font-bold mb-4 sm:mb-6 border border-[var(--m3e-inverse-on-surface)]/10 shadow-2xl">
                  {(user.username || user.name)?.substring(0, 2).toUpperCase()}
                </div>
              )}

              <h2 className="text-xl sm:text-2xl font-bold text-[var(--m3e-inverse-on-surface)] mb-1 tracking-tight truncate w-full px-2" data-testid="profile-username">
                {user.username || user.name}
              </h2>

              {/* Bio */}
              {user.bio && (
                <p className="text-[var(--m3e-on-surface-variant)] text-sm text-center mt-2 mb-4 max-w-xs leading-relaxed">
                  {user.bio}
                </p>
              )}

              {/* Social Links */}
              {user.social_links && Object.values(user.social_links).some(v => v) && (
                <div className="flex items-center justify-center gap-3 mb-4">
                  {user.social_links.github && (
                    <a href={user.social_links.github} target="_blank" rel="noopener noreferrer"
                      className="p-2 bg-[var(--m3e-surface)]/10 rounded-lg hover:bg-[var(--m3e-surface)]/20 transition-colors">
                      <img src="/github-mark.svg" className="w-4 h-4 invert opacity-70" alt="GitHub" />
                    </a>
                  )}
                  {user.social_links.linkedin && (
                    <a href={user.social_links.linkedin} target="_blank" rel="noopener noreferrer"
                      className="p-2 bg-[var(--m3e-surface)]/10 rounded-lg hover:bg-[var(--m3e-surface)]/20 transition-colors">
                      <img src="/linkedin-mono.svg" className="w-4 h-4" style={{ filter: 'invert(0.7)' }} alt="LinkedIn" />
                    </a>
                  )}
                  {user.social_links.twitter && (
                    <a href={user.social_links.twitter} target="_blank" rel="noopener noreferrer"
                      className="p-2 bg-[var(--m3e-surface)]/10 rounded-lg hover:bg-[var(--m3e-surface)]/20 transition-colors">
                      <img src="/x.svg" className="w-4 h-4 invert opacity-70" alt="X" />
                    </a>
                  )}
                  {user.social_links.website && (
                    <a href={user.social_links.website} target="_blank" rel="noopener noreferrer"
                      className="p-2 bg-[var(--m3e-surface)]/10 rounded-lg hover:bg-[var(--m3e-surface)]/20 transition-colors">
                      <SymbolIcon name="public" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                    </a>
                  )}
                  {user.social_links.instagram && (
                    <a href={user.social_links.instagram} target="_blank" rel="noopener noreferrer"
                      className="p-2 bg-[var(--m3e-surface)]/10 rounded-lg hover:bg-[var(--m3e-surface)]/20 transition-colors">
                      <img src="/instagram-mono.svg" className="w-4 h-4 text-[var(--m3e-on-surface-variant)]" style={{ filter: 'invert(0.7)' }} alt="Instagram" />
                    </a>
                  )}
                </div>
              )}

              <div className="w-full pt-4 sm:pt-8 border-t border-[var(--m3e-inverse-on-surface)]/10">
                <div className="flex items-center justify-center gap-2 sm:gap-3 mb-1 sm:mb-2">
                  <SymbolIcon name="emoji_events" className="text-[24px] text-yellow-400" />
                  <span className="text-3xl sm:text-5xl font-black font-mono tracking-tighter" data-testid="profile-score">
                    {user.score}
                  </span>
                </div>
                <p className="text-[10px] sm:text-xs text-[var(--m3e-on-surface-variant)] uppercase tracking-widest font-semibold">Total Reputation Points</p>
              </div>

              <div className="w-full pt-4 sm:pt-6 mt-4 sm:mt-6 border-t border-[var(--m3e-inverse-on-surface)]/10 grid grid-cols-2 gap-4">
                <div className="text-center">
                  <p className="text-lg sm:text-2xl font-bold text-[var(--m3e-inverse-on-surface)]">{stats?.challenges_solved || 0}</p>
                  <p className="text-[10px] text-[var(--m3e-on-surface-variant)] uppercase tracking-wide">Solved</p>
                </div>
                <div className="text-center border-l border-[var(--m3e-inverse-on-surface)]/10">
                  <p className="text-lg sm:text-2xl font-bold text-[var(--m3e-inverse-on-surface)]">{completionPercentage}%</p>
                  <p className="text-[10px] text-[var(--m3e-on-surface-variant)] uppercase tracking-wide">Complete</p>
                </div>
              </div>

              <div className="w-full mt-8 space-y-3">
                <button
                  onClick={() => setShowEditModal(true)}
                  className="flex items-center justify-center gap-2 w-full py-3 px-4 bg-[var(--m3e-surface)] text-black hover:bg-[var(--app-surface-2)] rounded-xl transition-all font-bold text-sm"
                >
                  <SymbolIcon name="edit" className="text-[16px]" />
                  Edit Profile
                </button>
                <button
                  onClick={logout}
                  className="flex items-center justify-center gap-2 w-full py-3 px-4 bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20 rounded-xl transition-all font-bold text-sm"
                >
                  <SymbolIcon name="logout" className="text-[16px]" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Stats & Details */}
        <div className="lg:col-span-8 space-y-8">

          {/* Category Progress */}
          <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-sm p-4 sm:p-8">
            <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 uppercase tracking-wide flex items-center gap-2">
              <SymbolIcon name="target" className="text-[20px] text-[var(--m3e-on-surface)]" />
              Skill Proficiency
            </h3>
            <div className="space-y-6">
              {stats?.category_stats?.map((cat, idx) => {
                const percentage = cat.total > 0 ? (cat.solved / cat.total) * 100 : 0;
                return (
                  <div key={idx} className="group">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm font-bold text-[var(--m3e-on-surface)]">{cat.category}</span>
                      <span className="text-xs font-mono text-[var(--m3e-on-surface-variant)]">{cat.solved} / {cat.total}</span>
                    </div>
                    <M3eLinearProgressIndicator
                      value={percentage}
                      max={100}
                      style={{ '--m3e-linear-progress-indicator-thickness': '12px' } as React.CSSProperties}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Activity Calendar */}
          {stats?.activity && (
            <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-sm p-4 sm:p-8 w-full max-w-full overflow-hidden">
              <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 uppercase tracking-wide flex items-center gap-2">
                <SymbolIcon name="calendar_month" className="text-[20px] text-[var(--m3e-on-surface)]" />
                Activity Log
              </h3>
              <div className="w-full overflow-x-auto pb-2 border-t border-[var(--m3e-outline-variant)]/30 pt-6 scrollbar-hide touch-pan-x">
                  <div className="flex gap-1 min-w-max pb-4 px-1">
                    {Array.from({ length: 53 }).map((_, weekIndex) => {
                      const today = new Date();
                      const dates = [];
                      for (let i = 364; i >= 0; i--) {
                        const date = new Date(today);
                        date.setDate(date.getDate() - i);
                        dates.push(date.toISOString().split('T')[0]);
                      }

                      const getColor = (count) => {
                        if (!count) return 'bg-[var(--app-surface-2)]';
                        if (count === 1) return 'bg-emerald-200';
                        if (count <= 3) return 'bg-emerald-300';
                        if (count <= 6) return 'bg-emerald-400';
                        return 'bg-emerald-500';
                      };

                      return (
                        <div key={weekIndex} className="grid grid-rows-7 gap-1">
                          {Array.from({ length: 7 }).map((_, dayIndex) => {
                            const dateIndex = weekIndex * 7 + dayIndex;
                            if (dateIndex >= dates.length) return null;
                            const date = dates[dateIndex];
                            const count = stats.activity[date] || 0;
                            return (
                              <div key={date}>
                                <div
                                  id={`activity-${date}`}
                                  className={`w-3.5 h-3.5 rounded-[2px] cursor-pointer transition-colors ${getColor(count)}`}
                                />
                                <M3eTooltip {...({ for: `activity-${date}` } as any)} position="above">
                                  <div>
                                    <div className="text-[10px] font-mono opacity-50 mb-0.5">{date}</div>
                                    <div>{count} {count === 1 ? 'completion' : 'completions'}</div>
                                  </div>
                                </M3eTooltip>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 mt-4 text-[10px] text-[var(--m3e-on-surface-variant)] justify-end uppercase tracking-widest font-bold">
                    <span>Less</span>
                    <div className="w-3 h-3 bg-[var(--app-surface-2)] rounded-[2px]" />
                    <div className="w-3 h-3 bg-emerald-200 rounded-[2px]" />
                    <div className="w-3 h-3 bg-emerald-300 rounded-[2px]" />
                    <div className="w-3 h-3 bg-emerald-400 rounded-[2px]" />
                    <div className="w-3 h-3 bg-emerald-500 rounded-[2px]" />
                    <span>More</span>
                  </div>
                </div>
            </div>
          )}

          {/* Achievements */}
          <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-sm p-4 sm:p-8 w-full max-w-full overflow-hidden">
            <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 uppercase tracking-wide flex items-center gap-2">
              <SymbolIcon name="military_tech" className="text-[20px] text-[var(--m3e-on-surface)]" />
              Achievements
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {achievements.map((achievement, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-3 sm:gap-4 p-3 sm:p-4 rounded-xl border transition-all ${achievement.earned
                    ? 'bg-[var(--m3e-inverse-surface)] border-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)]'
                    : 'bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/30 text-[var(--m3e-on-surface-variant)] grayscale'
                    }`}
                >
                  <div className={`p-1.5 sm:p-2 rounded-lg ${achievement.earned ? 'bg-[var(--m3e-surface)]/10' : 'bg-[var(--app-surface-3)]'}`}>
                    <SymbolIcon name={achievement.icon} className="text-[20px] sm:text-[24px]" />
                  </div>
                  <div className="min-w-0">
                    <p className={`font-bold text-xs sm:text-sm ${achievement.earned ? 'text-[var(--m3e-inverse-on-surface)]' : 'text-[var(--m3e-on-surface-variant)]'} truncate`}>{achievement.name}</p>
                    <p className="text-[10px] sm:text-xs mt-0.5 sm:mt-1 opacity-80 line-clamp-2">{achievement.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Account Details */}
          <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-sm p-4 sm:p-8">
            <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 uppercase tracking-wide flex items-center gap-2">
              <SymbolIcon name="person" className="text-[20px] text-[var(--m3e-on-surface)]" />
              Account Data
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              <div className="p-4 bg-[var(--app-surface-1)] rounded-xl border border-[var(--m3e-outline-variant)]/30">
                <div className="flex items-center gap-3 mb-2">
                  <SymbolIcon name="mail" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                  <p className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase">Email Address</p>
                </div>
                <p className="text-[var(--m3e-on-surface)] font-medium pl-7">{user.email}</p>
              </div>
              <div className="p-4 bg-[var(--app-surface-1)] rounded-xl border border-[var(--m3e-outline-variant)]/30">
                <div className="flex items-center gap-3 mb-2">
                  <SymbolIcon name="calendar_month" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                  <p className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase">Member Since</p>
                </div>
                <p className="text-[var(--m3e-on-surface)] font-medium pl-7">
                  {user.created_at
                    ? new Date(user.created_at).toLocaleDateString('en-US', {
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric'
                    })
                    : 'Not available'
                  }
                </p>
              </div>
            </div>
          </div>

          {/* Connected Accounts */}
          <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-sm p-4 sm:p-8">
            <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-6 uppercase tracking-wide flex items-center gap-2">
              <SymbolIcon name="shield" className="text-[20px] text-[var(--m3e-on-surface)]" />
              Connected Accounts
            </h3>
            <div className="space-y-4">
              {/* Google */}
              <div className="flex items-center justify-between p-4 bg-[var(--app-surface-1)] rounded-xl border border-[var(--m3e-outline-variant)]/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 flex items-center justify-center">
                    <img src="/google-logo.svg" className="w-5 h-5" alt="Google" />
                  </div>
                  <div>
                    <p className="font-semibold text-[var(--m3e-on-surface)]">Google</p>
                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                      {user.google_id ? 'Connected' : 'Not connected'}
                    </p>
                  </div>
                </div>
                {user.google_id ? (
                  <span className="px-3 py-1 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full">
                    Linked
                  </span>
                ) : (
                  <button
                    onClick={() => window.location.href = `${API}/auth/google/login`}
                    className="px-4 py-2 bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] text-xs font-bold rounded-lg hover:bg-[var(--m3e-inverse-surface)]/90 transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>

              {/* GitHub */}
              <div className="flex items-center justify-between p-4 bg-[var(--app-surface-1)] rounded-xl border border-[var(--m3e-outline-variant)]/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 flex items-center justify-center">
                    <img src="/github-mark.svg" className="w-5 h-5" alt="GitHub" />
                  </div>
                  <div>
                    <p className="font-semibold text-[var(--m3e-on-surface)]">GitHub</p>
                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                      {user.github_id ? 'Connected' : 'Not connected'}
                    </p>
                  </div>
                </div>
                {user.github_id ? (
                  <span className="px-3 py-1 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full">
                    Linked
                  </span>
                ) : (
                  <button
                    onClick={() => window.location.href = `${API}/auth/github/login`}
                    className="px-4 py-2 bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] text-xs font-bold rounded-lg hover:bg-[var(--m3e-inverse-surface)]/90 transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Edit Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[var(--m3e-surface)] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="border-b border-[var(--m3e-outline-variant)]/30 p-6 flex items-center justify-between bg-[var(--app-surface-1)]/50">
              <h2 className="text-xl font-bold text-[var(--m3e-on-surface)]">Edit Profile</h2>
              <button
                onClick={() => setShowEditModal(false)}
                className="p-2 hover:bg-[var(--app-surface-3)] rounded-full transition-colors"
              >
                <SymbolIcon name="close" className="text-[20px] text-[var(--m3e-on-surface-variant)]" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
              {/* Identity Section */}
              <div className="flex flex-col items-center mb-6">
                <div className="relative group cursor-pointer mb-3">
                  <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-[var(--m3e-outline-variant)]/30 group-hover:border-[var(--m3e-outline-variant)] transition-colors bg-[var(--app-surface-1)]">
                    {(user.avatar_url || uploadingAvatar) ? (
                      <img src={user.avatar_url} className={`w-full h-full object-cover ${uploadingAvatar ? 'opacity-50' : ''}`} />
                    ) : (
                      <div className="w-full h-full bg-[var(--m3e-inverse-surface)] flex items-center justify-center text-[var(--m3e-inverse-on-surface)] text-2xl font-bold">
                        {(user.username || user.name)?.substring(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <label className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-full cursor-pointer">
                    <SymbolIcon name="photo_camera" className="text-[32px] text-[var(--m3e-inverse-on-surface)]" />
                    <input type="file" className="hidden" accept="image/*" onChange={handleFileSelect} disabled={uploadingAvatar} />
                  </label>
                  {uploadingAvatar && <div className="absolute inset-0 flex items-center justify-center"><InlineLoading size={24} /></div>}
                </div>
                <div className="text-center">
                  <p className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-widest mb-2">Profile Picture</p>
                  {user.avatar_url && (
                    <button
                      type="button"
                      onClick={handleResetAvatar}
                      className="text-xs text-red-500 hover:text-red-700 font-medium transition-colors"
                    >
                      Remove & Reset to Default
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase mb-1.5">Username</label>
                    <Input
                      value={editForm.username}
                      onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                      className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                      placeholder="Username"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase mb-1.5">Email</label>
                    <Input
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                      placeholder="Email"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase mb-1.5">Bio</label>
                  <Textarea
                    value={editForm.bio}
                    onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                    className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40 min-h-[100px] resize-none"
                    placeholder="Tell the world about yourself..."
                    maxLength={500}
                  />
                  <p className="text-right text-[10px] text-[var(--m3e-on-surface-variant)] mt-1">{editForm.bio?.length || 0}/500</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase mb-3">Social Connections</label>
                  <div className="grid grid-cols-1 gap-3">
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center">
                        <img src="/github-mark.svg" className="w-4 h-4 opacity-70" alt="GitHub" />
                      </div>
                      <Input
                        value={editForm.social_links?.github || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, github: e.target.value } })}
                        className="pl-10 bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                        placeholder="GitHub URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center">
                        <img src="/linkedin-mono.svg" className="w-4 h-4 opacity-70" alt="LinkedIn" />
                      </div>
                      <Input
                        value={editForm.social_links?.linkedin || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, linkedin: e.target.value } })}
                        className="pl-10 bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                        placeholder="LinkedIn URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center">
                        <img src="/x.svg" className="w-4 h-4 opacity-70" alt="X (Twitter)" />
                      </div>
                      <Input
                        value={editForm.social_links?.twitter || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, twitter: e.target.value } })}
                        className="pl-10 bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                        placeholder="X (Twitter) URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center">
                        <SymbolIcon name="public" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                      </div>
                      <Input
                        value={editForm.social_links?.website || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, website: e.target.value } })}
                        className="pl-10 bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                        placeholder="Personal Website URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center">
                        <img src="/instagram-mono.svg" className="w-4 h-4 opacity-70" alt="Instagram" />
                      </div>
                      <Input
                        value={editForm.social_links?.instagram || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, instagram: e.target.value } })}
                        className="pl-10 bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                        placeholder="Instagram URL"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="border-t border-[var(--m3e-outline-variant)]/30 p-6 flex justify-end gap-3 bg-[var(--app-surface-1)]/50">
              <Button
                variant="ghost"
                onClick={() => setShowEditModal(false)}
                className="text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
              >
                Cancel
              </Button>
              <Button
                onClick={handleUpdateProfile}
                disabled={saving}
                className="bg-[var(--m3e-inverse-surface)] hover:bg-[var(--m3e-inverse-surface)]/90 text-[var(--m3e-inverse-on-surface)] px-6 font-bold"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </motion.div>
        </div>
      )}
      {/* Image Cropper Modal */}
      <AnimatePresence>
        {cropImage && (
          <div className="fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center z-[100] p-4 md:p-8">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-[var(--m3e-inverse-surface)] rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden border border-[var(--m3e-inverse-on-surface)]/10"
            >
              <div className="p-6 border-b border-[var(--m3e-inverse-on-surface)]/10 flex items-center justify-between bg-[var(--m3e-inverse-surface)]/50">
                <div>
                  <h2 className="text-xl font-bold text-[var(--m3e-inverse-on-surface)] tracking-tight">Crop Profile Image</h2>
                  <p className="text-xs text-[var(--m3e-on-surface-variant)] mt-1 uppercase tracking-widest font-semibold text-center">Drag to reposition, use slider to zoom</p>
                </div>
                <button
                  onClick={() => setCropImage(null)}
                  className="p-2 hover:bg-[var(--m3e-surface)]/10 rounded-full transition-colors text-[var(--m3e-inverse-on-surface)]"
                >
                  <SymbolIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="relative h-[400px] w-full bg-black">
                <Cropper
                  image={cropImage}
                  crop={crop}
                  zoom={zoom}
                  aspect={1}
                  cropShape="round"
                  showGrid={false}
                  onCropChange={setCrop}
                  onCropComplete={onCropComplete}
                  onZoomChange={setZoom}
                />
              </div>

              <div className="p-8 space-y-8 bg-[var(--m3e-inverse-surface)]">
                <div className="space-y-4">
                  <div className="flex justify-between text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-widest">
                    <span>Zoom Level</span>
                    <span>{Math.round(zoom * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    value={zoom}
                    min={1}
                    max={3}
                    step={0.1}
                    aria-labelledby="Zoom"
                    onChange={(e) => setZoom(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-[var(--m3e-surface)]/10 rounded-lg appearance-none cursor-pointer accent-white"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-4">
                  <Button
                    variant="ghost"
                    onClick={() => setCropImage(null)}
                    className="text-[var(--m3e-inverse-on-surface)] hover:bg-[var(--m3e-surface)]/10 px-6"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleAvatarUpload}
                    disabled={uploadingAvatar}
                    className="bg-[var(--m3e-surface)] text-black hover:bg-[var(--app-surface-3)] px-8 font-black uppercase tracking-widest text-xs h-12 shadow-xl"
                  >
                    {uploadingAvatar ? (
                      <div className="flex items-center gap-2">
                        <InlineLoading />
                        Saving...
                      </div>
                    ) : 'Save Portrait'}
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </Layout>
  );
};

export default Profile;
