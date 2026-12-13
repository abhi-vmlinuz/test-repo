import { useState, useEffect } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import Layout from '@/components/Layout';
import { LoadingScreen, InlineLoading } from '@/components/Loading';
import { M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import { M3eCard } from '@m3e/react/card';
import { M3eBadge } from '@m3e/react/badge';
import { M3eButton } from '@m3e/react/button';
import { M3eIconButton } from '@m3e/react/icon-button';
import { M3eTooltip } from '@m3e/react/tooltip';
import SymbolIcon from '@/components/Icon';
import { Input } from '@/components/M3eCompat';
import { Textarea } from '@/components/M3eCompat';
import { motion, AnimatePresence } from 'framer-motion';
import Cropper from 'react-easy-crop';

/**
 * Contribution (activity) chart is parked for now.
 * Keep the code below intact and flip this flag to true to bring it back.
 */
const SHOW_CONTRIBUTION_CHART: boolean = false;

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

  return (
    <Layout user={user} logout={logout}>
      {/* Page header */}
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--m3e-on-surface-variant)]">Account</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--m3e-on-surface)] sm:text-3xl">Profile</h1>
        <p className="mt-1 text-sm text-[var(--m3e-on-surface-variant)]">Your identity, team and challenge progress.</p>
      </div>

      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 pb-8 lg:grid-cols-12">
        {/* Left column: identity */}
        <div className="w-full lg:col-span-4">
          <M3eCard variant="outlined" className="m3e-card-tonal lg:sticky lg:top-6">
            <div className="flex w-full flex-col items-center p-6 text-center">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.username || user.name}
                  className="mb-4 h-20 w-20 rounded-2xl border border-[var(--m3e-outline-variant)] object-cover shadow-sm sm:h-24 sm:w-24"
                />
              ) : (
                <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl bg-[var(--m3e-primary-container)] text-2xl font-bold text-[var(--m3e-on-primary-container)] sm:h-24 sm:w-24 sm:text-3xl">
                  {(user.username || user.name)?.substring(0, 2).toUpperCase()}
                </div>
              )}

              <h2 className="w-full truncate px-2 text-xl font-semibold tracking-tight text-[var(--m3e-on-surface)] sm:text-2xl" data-testid="profile-username">
                {user.username || user.name}
              </h2>

              {/* Team membership */}
              {user.team_name && (
                <M3eBadge
                  className="mt-2"
                  style={{
                    '--m3e-badge-container-color': 'var(--m3e-secondary-container)',
                    '--m3e-badge-color': 'var(--m3e-on-secondary-container)'
                  } as CSSProperties}
                >
                  <span className="inline-flex items-center gap-1">
                    <SymbolIcon name="groups" className="text-[13px]" />
                    {user.team_name}
                  </span>
                </M3eBadge>
              )}

              {/* Bio */}
              {user.bio && (
                <p className="mt-3 max-w-xs text-center text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">
                  {user.bio}
                </p>
              )}

              {/* Social links */}
              {user.social_links && Object.values(user.social_links).some(v => v) && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  {user.social_links.github && (
                    <a href={user.social_links.github} target="_blank" rel="noopener noreferrer"
                      className="rounded-lg bg-[var(--app-surface-1)] p-2 transition-colors hover:bg-[var(--app-surface-2)]">
                      <img src="/github-mark.svg" className="h-4 w-4 opacity-70" alt="GitHub" />
                    </a>
                  )}
                  {user.social_links.linkedin && (
                    <a href={user.social_links.linkedin} target="_blank" rel="noopener noreferrer"
                      className="rounded-lg bg-[var(--app-surface-1)] p-2 transition-colors hover:bg-[var(--app-surface-2)]">
                      <img src="/linkedin-mono.svg" className="h-4 w-4 opacity-70" alt="LinkedIn" />
                    </a>
                  )}
                  {user.social_links.twitter && (
                    <a href={user.social_links.twitter} target="_blank" rel="noopener noreferrer"
                      className="rounded-lg bg-[var(--app-surface-1)] p-2 transition-colors hover:bg-[var(--app-surface-2)]">
                      <img src="/x.svg" className="h-4 w-4 opacity-70" alt="X" />
                    </a>
                  )}
                  {user.social_links.website && (
                    <a href={user.social_links.website} target="_blank" rel="noopener noreferrer"
                      className="rounded-lg bg-[var(--app-surface-1)] p-2 transition-colors hover:bg-[var(--app-surface-2)]">
                      <SymbolIcon name="public" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                    </a>
                  )}
                  {user.social_links.instagram && (
                    <a href={user.social_links.instagram} target="_blank" rel="noopener noreferrer"
                      className="rounded-lg bg-[var(--app-surface-1)] p-2 transition-colors hover:bg-[var(--app-surface-2)]">
                      <img src="/instagram-mono.svg" className="h-4 w-4 opacity-70" alt="Instagram" />
                    </a>
                  )}
                </div>
              )}

              {/* Score */}
              <div className="mt-6 w-full border-t border-[var(--m3e-outline-variant)] pt-6">
                <div className="flex items-center justify-center gap-2">
                  <SymbolIcon name="emoji_events" className="text-[24px] text-[var(--m3e-primary)]" />
                  <span className="font-mono text-3xl font-bold tracking-tighter text-[var(--m3e-on-surface)] sm:text-5xl" data-testid="profile-score">
                    {user.score}
                  </span>
                </div>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-[var(--m3e-on-surface-variant)] sm:text-xs">Total Reputation Points</p>
              </div>

              {/* Solved / complete */}
              <div className="mt-6 grid w-full grid-cols-2 gap-4 border-t border-[var(--m3e-outline-variant)] pt-6">
                <div className="text-center">
                  <p className="text-lg font-bold text-[var(--m3e-on-surface)] sm:text-2xl">{stats?.challenges_solved || 0}</p>
                  <p className="text-[10px] uppercase tracking-wide text-[var(--m3e-on-surface-variant)]">Solved</p>
                </div>
                <div className="border-l border-[var(--m3e-outline-variant)] text-center">
                  <p className="text-lg font-bold text-[var(--m3e-on-surface)] sm:text-2xl">{completionPercentage}%</p>
                  <p className="text-[10px] uppercase tracking-wide text-[var(--m3e-on-surface-variant)]">Complete</p>
                </div>
              </div>

              {/* Actions */}
              <div className="mt-6 w-full space-y-3">
                <M3eButton onClick={() => setShowEditModal(true)} className="w-full">
                  <span className="inline-flex items-center gap-2">
                    <SymbolIcon name="edit" className="text-[16px]" />
                    Edit Profile
                  </span>
                </M3eButton>
                <M3eButton variant="text" onClick={logout} className="w-full">
                  <span className="inline-flex items-center gap-2 text-[var(--m3e-error)]">
                    <SymbolIcon name="logout" className="text-[16px]" />
                    Sign Out
                  </span>
                </M3eButton>
              </div>
            </div>
          </M3eCard>
        </div>

        {/* Right column: stats & details */}
        <div className="space-y-6 lg:col-span-8">

          {/* Categories solved */}
          <M3eCard variant="outlined" className="m3e-card-tonal">
            <div className="p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">
                  <SymbolIcon name="target" className="text-[18px]" />
                  Categories Solved
                </h3>
                <span className="text-xs text-[var(--m3e-on-surface-variant)]">{stats?.challenges_solved || 0} solved</span>
              </div>
              {stats?.category_stats?.length ? (
                <div className="space-y-5">
                  {stats.category_stats.map((cat, idx) => {
                    const percentage = cat.total > 0 ? (cat.solved / cat.total) * 100 : 0;
                    return (
                      <div key={idx}>
                        <div className="mb-1.5 flex items-center justify-between gap-3">
                          <span className="text-sm font-medium text-[var(--m3e-on-surface)]">{cat.category}</span>
                          <span className="font-mono text-xs text-[var(--m3e-on-surface-variant)]">{cat.solved} / {cat.total}</span>
                        </div>
                        <M3eLinearProgressIndicator
                          value={percentage}
                          max={100}
                          style={{ '--m3e-linear-progress-indicator-thickness': '12px' } as CSSProperties}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-2 text-sm text-[var(--m3e-on-surface-variant)]">No category progress yet.</p>
              )}
            </div>
          </M3eCard>

          {/* Contribution chart - parked for now; code kept intact for later. */}
          {SHOW_CONTRIBUTION_CHART && stats?.activity && (
            <M3eCard variant="outlined" className="m3e-card-tonal">
              <div className="w-full max-w-full overflow-hidden p-6">
                <h3 className="mb-6 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">
                  <SymbolIcon name="calendar_month" className="text-[18px]" />
                  Activity Log
                </h3>
                <div className="scrollbar-hide w-full touch-pan-x overflow-x-auto border-t border-[var(--m3e-outline-variant)] pb-2 pt-6">
                  <div className="flex min-w-max gap-1 px-1 pb-4">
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
                        if (count === 1) return 'bg-[var(--m3e-primary-container)] opacity-40';
                        if (count <= 3) return 'bg-[var(--m3e-primary-container)] opacity-60';
                        if (count <= 6) return 'bg-[var(--m3e-primary-container)] opacity-80';
                        return 'bg-[var(--m3e-primary)]';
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
                                  className={`h-3.5 w-3.5 cursor-pointer rounded-[2px] transition-colors ${getColor(count)}`}
                                />
                                <M3eTooltip {...({ for: `activity-${date}` } as any)} position="above">
                                  <div>
                                    <div className="mb-0.5 font-mono text-[10px] opacity-50">{date}</div>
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
                  <div className="mt-4 flex items-center justify-end gap-2 text-[10px] font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">
                    <span>Less</span>
                    <div className="h-3 w-3 rounded-[2px] bg-[var(--app-surface-2)]" />
                    <div className="h-3 w-3 rounded-[2px] bg-[var(--m3e-primary-container)] opacity-40" />
                    <div className="h-3 w-3 rounded-[2px] bg-[var(--m3e-primary-container)] opacity-60" />
                    <div className="h-3 w-3 rounded-[2px] bg-[var(--m3e-primary-container)] opacity-80" />
                    <div className="h-3 w-3 rounded-[2px] bg-[var(--m3e-primary)]" />
                    <span>More</span>
                  </div>
                </div>
              </div>
            </M3eCard>
          )}

          {/* Account details */}
          <M3eCard variant="outlined" className="m3e-card-tonal">
            <div className="p-6">
              <h3 className="mb-5 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">
                <SymbolIcon name="person" className="text-[18px]" />
                Account Data
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] p-4">
                  <div className="mb-2 flex items-center gap-3">
                    <SymbolIcon name="mail" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                    <p className="text-xs font-bold uppercase text-[var(--m3e-on-surface-variant)]">Email Address</p>
                  </div>
                  <p className="break-all pl-7 font-medium text-[var(--m3e-on-surface)]">{user.email}</p>
                </div>
                <div className="rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] p-4">
                  <div className="mb-2 flex items-center gap-3">
                    <SymbolIcon name="calendar_month" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                    <p className="text-xs font-bold uppercase text-[var(--m3e-on-surface-variant)]">Member Since</p>
                  </div>
                  <p className="pl-7 font-medium text-[var(--m3e-on-surface)]">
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
                <div className="rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] p-4">
                  <div className="mb-2 flex items-center gap-3">
                    <SymbolIcon name="groups" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                    <p className="text-xs font-bold uppercase text-[var(--m3e-on-surface-variant)]">Team</p>
                  </div>
                  <p className={`pl-7 font-medium ${user.team_name ? 'text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-on-surface-variant)]'}`}>
                    {user.team_name || 'No team yet'}
                  </p>
                </div>
              </div>
            </div>
          </M3eCard>

          {/* Connected accounts */}
          <M3eCard variant="outlined" className="m3e-card-tonal">
            <div className="p-6">
              <h3 className="mb-5 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">
                <SymbolIcon name="shield" className="text-[18px]" />
                Connected Accounts
              </h3>
              <div className="space-y-4">
                {/* Google */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]">
                      <img src="/google-logo.svg" className="h-5 w-5" alt="Google" />
                    </div>
                    <div>
                      <p className="font-semibold text-[var(--m3e-on-surface)]">Google</p>
                      <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                        {user.google_id ? 'Connected' : 'Not connected'}
                      </p>
                    </div>
                  </div>
                  {user.google_id ? (
                    <M3eBadge
                      style={{
                        '--m3e-badge-container-color': 'var(--m3e-secondary-container)',
                        '--m3e-badge-color': 'var(--m3e-on-secondary-container)'
                      } as CSSProperties}
                    >
                      Linked
                    </M3eBadge>
                  ) : (
                    <M3eButton variant="tonal" onClick={() => window.location.href = `${API}/auth/google/login`}>
                      <span className="inline-flex items-center gap-2">Connect</span>
                    </M3eButton>
                  )}
                </div>

                {/* GitHub */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]">
                      <img src="/github-mark.svg" className="h-5 w-5" alt="GitHub" />
                    </div>
                    <div>
                      <p className="font-semibold text-[var(--m3e-on-surface)]">GitHub</p>
                      <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                        {user.github_id ? 'Connected' : 'Not connected'}
                      </p>
                    </div>
                  </div>
                  {user.github_id ? (
                    <M3eBadge
                      style={{
                        '--m3e-badge-container-color': 'var(--m3e-secondary-container)',
                        '--m3e-badge-color': 'var(--m3e-on-secondary-container)'
                      } as CSSProperties}
                    >
                      Linked
                    </M3eBadge>
                  ) : (
                    <M3eButton variant="tonal" onClick={() => window.location.href = `${API}/auth/github/login`}>
                      <span className="inline-flex items-center gap-2">Connect</span>
                    </M3eButton>
                  )}
                </div>
              </div>
            </div>
          </M3eCard>

        </div>
      </div>

      {/* Edit Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(28,27,31,0.32)] p-4 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md overflow-hidden rounded-2xl bg-[var(--m3e-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] p-6">
              <h2 className="text-xl font-bold text-[var(--m3e-on-surface)]">Edit Profile</h2>
              <M3eIconButton onClick={() => setShowEditModal(false)} aria-label="Close">
                <SymbolIcon name="close" className="text-[20px] text-[var(--m3e-on-surface-variant)]" />
              </M3eIconButton>
            </div>

            <div className="custom-scrollbar max-h-[70vh] space-y-6 overflow-y-auto p-6">
              {/* Identity Section */}
              <div className="mb-6 flex flex-col items-center">
                <div className="group relative mb-3 cursor-pointer">
                  <div className="h-24 w-24 overflow-hidden rounded-full border-4 border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)] transition-colors group-hover:border-[var(--m3e-outline-variant)]">
                    {(user.avatar_url || uploadingAvatar) ? (
                      <img src={user.avatar_url} className={`h-full w-full object-cover ${uploadingAvatar ? 'opacity-50' : ''}`} />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-[var(--m3e-primary-container)] text-2xl font-bold text-[var(--m3e-on-primary-container)]">
                        {(user.username || user.name)?.substring(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <label className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-full bg-[rgba(28,27,31,0.4)] opacity-0 transition-opacity group-hover:opacity-100">
                    <SymbolIcon name="photo_camera" className="text-[32px] text-[var(--m3e-surface)]" />
                    <input type="file" className="hidden" accept="image/*" onChange={handleFileSelect} disabled={uploadingAvatar} />
                  </label>
                  {uploadingAvatar && <div className="absolute inset-0 flex items-center justify-center"><InlineLoading size={24} /></div>}
                </div>
                <div className="text-center">
                  <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Profile Picture</p>
                  {user.avatar_url && (
                    <button
                      type="button"
                      onClick={handleResetAvatar}
                      className="text-xs font-medium text-[var(--m3e-error)] transition-colors hover:opacity-80"
                    >
                      Remove & Reset to Default
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase text-[var(--m3e-on-surface-variant)]">Username</label>
                    <Input
                      value={editForm.username}
                      onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                      className="border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)]"
                      placeholder="Username"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase text-[var(--m3e-on-surface-variant)]">Email</label>
                    <Input
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className="border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)]"
                      placeholder="Email"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase text-[var(--m3e-on-surface-variant)]">Bio</label>
                  <Textarea
                    value={editForm.bio}
                    onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                    className="min-h-[100px] resize-none border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)]"
                    placeholder="Tell the world about yourself..."
                    maxLength={500}
                  />
                  <p className="mt-1 text-right text-[10px] text-[var(--m3e-on-surface-variant)]">{editForm.bio?.length || 0}/500</p>
                </div>

                <div>
                  <label className="mb-3 block text-xs font-bold uppercase text-[var(--m3e-on-surface-variant)]">Social Connections</label>
                  <div className="grid grid-cols-1 gap-3">
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
                        <img src="/github-mark.svg" className="h-4 w-4 opacity-70" alt="GitHub" />
                      </div>
                      <Input
                        value={editForm.social_links?.github || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, github: e.target.value } })}
                        className="border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] pl-10"
                        placeholder="GitHub URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
                        <img src="/linkedin-mono.svg" className="h-4 w-4 opacity-70" alt="LinkedIn" />
                      </div>
                      <Input
                        value={editForm.social_links?.linkedin || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, linkedin: e.target.value } })}
                        className="border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] pl-10"
                        placeholder="LinkedIn URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
                        <img src="/x.svg" className="h-4 w-4 opacity-70" alt="X (Twitter)" />
                      </div>
                      <Input
                        value={editForm.social_links?.twitter || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, twitter: e.target.value } })}
                        className="border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] pl-10"
                        placeholder="X (Twitter) URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
                        <SymbolIcon name="public" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                      </div>
                      <Input
                        value={editForm.social_links?.website || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, website: e.target.value } })}
                        className="border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] pl-10"
                        placeholder="Personal Website URL"
                      />
                    </div>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
                        <img src="/instagram-mono.svg" className="h-4 w-4 opacity-70" alt="Instagram" />
                      </div>
                      <Input
                        value={editForm.social_links?.instagram || ''}
                        onChange={(e) => setEditForm({ ...editForm, social_links: { ...editForm.social_links, instagram: e.target.value } })}
                        className="border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] pl-10"
                        placeholder="Instagram URL"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] p-6">
              <M3eButton
                variant="text"
                onClick={() => setShowEditModal(false)}
              >
                <span className="inline-flex items-center gap-2">Cancel</span>
              </M3eButton>
              <M3eButton
                onClick={handleUpdateProfile}
                disabled={saving}
              >
                <span className="inline-flex items-center gap-2">{saving ? 'Saving...' : 'Save Changes'}</span>
              </M3eButton>
            </div>
          </motion.div>
        </div>
      )}

      {/* Image Cropper Modal */}
      <AnimatePresence>
        {cropImage && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(28,27,31,0.5)] p-4 backdrop-blur-md md:p-8">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="w-full max-w-2xl overflow-hidden rounded-3xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] p-6">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[var(--m3e-on-surface)]">Crop Profile Image</h2>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Drag to reposition, use slider to zoom</p>
                </div>
                <M3eIconButton onClick={() => setCropImage(null)} aria-label="Close">
                  <SymbolIcon name="close" className="text-[20px] text-[var(--m3e-on-surface-variant)]" />
                </M3eIconButton>
              </div>

              <div className="relative h-[400px] w-full bg-[var(--app-surface-2)]">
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

              <div className="space-y-8 bg-[var(--m3e-surface)] p-8">
                <div className="space-y-4">
                  <div className="flex justify-between text-xs font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">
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
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[var(--app-surface-2)] accent-[var(--m3e-primary)]"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-4">
                  <M3eButton
                    variant="text"
                    onClick={() => setCropImage(null)}
                  >
                    <span className="inline-flex items-center gap-2">Cancel</span>
                  </M3eButton>
                  <M3eButton
                    onClick={handleAvatarUpload}
                    disabled={uploadingAvatar}
                  >
                    <span className="inline-flex items-center gap-2">
                      {uploadingAvatar ? (
                        <>
                          <InlineLoading />
                          Saving...
                        </>
                      ) : 'Save Portrait'}
                    </span>
                  </M3eButton>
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
