import { useState, useEffect, useRef, type CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import SymbolIcon from '@/components/Icon';
import { LoadingScreen, InlineLoading } from '@/components/Loading';
import { M3eCircularProgressIndicator, M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import { M3eLoadingIndicator } from '@m3e/react/loading-indicator';
import { M3eFormField } from '@m3e/react/form-field';
import { M3eButton } from '@m3e/react/button';
import { M3eIconButton } from '@m3e/react/icon-button';
import { M3eDialog } from '@m3e/react/dialog';
import { M3eBadge } from '@m3e/react/badge';
import { M3eCard } from '@m3e/react/card';
import { M3eCallout } from '@m3e/react/callout';
import { motion } from 'framer-motion';
import TerminalComponent from '@/components/TerminalComponent';
import BetaFeature from '@/components/BetaFeature';
import CodingArenaView from '@/components/CodingArenaView';
import { renderMarkdown } from '@/lib/markdown';

const TERMINAL_SESSION_STATUSES = new Set(['none', 'expired', 'stopped', 'terminated']);
// Extension only opens near the end of a session; mirrors the backend rule.
const EXTEND_WINDOW_MINUTES = 20;

/** M3E badges take their colours from custom properties, not Tailwind classes. */
const badgeTone = (container: string, color: string) => ({
  '--m3e-badge-container-color': container,
  '--m3e-badge-color': color,
} as CSSProperties);

const DIFFICULTY_META: Record<string, { label: string; dot: string; container: string; color: string }> = {
  easy: { label: 'Easy', dot: '#10b981', container: '#E8F5E9', color: '#1B5E20' },
  medium: { label: 'Medium', dot: '#f59e0b', container: '#FFF4E0', color: '#7A4D00' },
  hard: { label: 'Hard', dot: '#ef4444', container: '#FDECEA', color: '#8E1B1B' },
};

const difficultyMeta = (difficulty?: string) =>
  DIFFICULTY_META[(difficulty || '').toLowerCase()] ?? {
    label: difficulty ? difficulty[0].toUpperCase() + difficulty.slice(1) : 'Unknown',
    dot: 'var(--m3e-outline)',
    container: 'var(--app-surface-2)',
    color: 'var(--m3e-on-surface-variant)',
  };

const ChallengeDetail = ({ user, logout }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [challenge, setChallenge] = useState(null);
  const [flagInput, setFlagInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [unlockedHints, setUnlockedHints] = useState([]);
  const [dockerInstance, setDockerInstance] = useState(null);
  // Check sessionStorage for pending start state - persists across navigation
  const [startingDocker, setStartingDocker] = useState(() => {
    const storedStarting = sessionStorage.getItem(`docker-starting-${id}`);
    return storedStarting === 'true';
  });
  const [stoppingDocker, setStoppingDocker] = useState(false);
  const [extendingDocker, setExtendingDocker] = useState(false);
  const [remainingTime, setRemainingTime] = useState({ mins: 60, secs: 0 });
  const [dockerStatus, setDockerStatus] = useState('none');
  const [submitResult, setSubmitResult] = useState(null);

  // Question states
  const [questionInputs, setQuestionInputs] = useState({});
  const [solvedQuestions, setSolvedQuestions] = useState([]);
  const [submittingQuestion, setSubmittingQuestion] = useState(null);
  const [artifacts, setArtifacts] = useState([]);
  const [visibleHints, setVisibleHints] = useState<number[]>([]); // Track which unlocked hints are currently visible

  // Persist startingDocker state to sessionStorage

  // Terminal State
  const [terminalVmId, setTerminalVmId] = useState<string | null>(null);
  // Set when the user closes the terminal on purpose, so the 30s session poll
  // doesn't silently reopen it. Cleared when they ask for it again.
  const terminalDismissed = useRef(false);
  // Dark inset panels: override the M3E tokens locally so every child
  // (text, borders, buttons) flips to the inverse palette without touching
  // each element. Only the panels go dark - the page stays light.
  const darkPanelStyle = {
    '--m3e-surface': 'var(--m3e-inverse-surface)',
    '--m3e-on-surface': 'var(--m3e-inverse-on-surface)',
    '--m3e-on-surface-variant': 'color-mix(in srgb, var(--m3e-inverse-on-surface) 72%, transparent)',
    '--m3e-outline': 'color-mix(in srgb, var(--m3e-inverse-on-surface) 40%, transparent)',
    '--m3e-outline-variant': 'color-mix(in srgb, var(--m3e-inverse-on-surface) 24%, transparent)',
    '--m3e-primary': 'var(--m3e-inverse-primary)',
    '--m3e-on-primary': 'var(--m3e-inverse-surface)',
    '--m3e-primary-container': 'rgba(255,255,255,0.1)',
    '--m3e-on-primary-container': 'var(--m3e-inverse-on-surface)',
    '--m3e-secondary-container': 'rgba(255,255,255,0.08)',
    '--m3e-on-secondary-container': 'var(--m3e-inverse-on-surface)',
    '--m3e-tertiary-container': 'rgba(255,255,255,0.08)',
    '--m3e-on-tertiary-container': 'var(--m3e-inverse-on-surface)',
    '--app-surface-1': 'rgba(255,255,255,0.05)',
    '--app-surface-2': 'rgba(255,255,255,0.09)',
  } as CSSProperties;
  const [startingTerminal, setStartingTerminal] = useState(false);
  const [showOsModal, setShowOsModal] = useState(false);
  // The AttackBox session as the engine sees it. Kept separate from the
  // terminal being open: the pod can be running while the terminal is closed.
  const [attackboxSession, setAttackboxSession] = useState<any>(null);
  const [attackboxRemaining, setAttackboxRemaining] = useState({ mins: 0, secs: 0 });

  const refreshAttackboxSession = async () => {
    try {
      const res = await axios.get(`${API}/attackbox/sessions/current`);
      if (res.data?.session_id) {
        setAttackboxSession(res.data);
        // Reattach the terminal: after a reload, tab close or logout/login
        // this is what makes the AttackBox come back instead of showing
        // "Start" while the pod is already running. But once the user closes
        // the terminal on purpose, leave it closed until they reopen it.
        if (!terminalDismissed.current) {
          setTerminalVmId((prev) => prev ?? res.data.session_id);
        }
      } else {
        setAttackboxSession(null);
      }
    } catch (e) {
      console.error('Failed to load attackbox session', e);
    }
  };

  // Restore on mount, then keep it honest with the engine.
  useEffect(() => {
    refreshAttackboxSession();
    const interval = setInterval(refreshAttackboxSession, 30000);
    return () => clearInterval(interval);
  }, [id]);

  // Warn once when the AttackBox is about to expire: the pod dies silently
  // otherwise and the work in it is gone.
  const expiryWarned = useRef(false);
  useEffect(() => {
    if (!attackboxSession?.expires_at) {
      expiryWarned.current = false;
      return;
    }
    const left = new Date(attackboxSession.expires_at).getTime() - Date.now();
    if (left > 0 && left <= 5 * 60 * 1000 && !expiryWarned.current) {
      expiryWarned.current = true;
      toast.warning('AttackBox expires in under 5 minutes. Extend it if you are still working.');
    }
  }, [attackboxRemaining.mins, attackboxSession?.expires_at]);

  // Countdown for the AttackBox, same as the lab instance timer.
  useEffect(() => {
    if (!attackboxSession?.expires_at) return;
    const tick = () => {
      const diff = new Date(attackboxSession.expires_at).getTime() - Date.now();
      const total = Math.max(0, Math.floor(diff / 1000));
      setAttackboxRemaining({ mins: Math.floor(total / 60), secs: total % 60 });
      if (diff <= 0) {
        setAttackboxSession(null);
        setTerminalVmId(null);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [attackboxSession?.expires_at]);

  const handleOpenTerminalModal = () => {
    terminalDismissed.current = false;
    if (attackboxSession?.session_id) {
      // Running: just reattach, never spawn a second pod.
      setTerminalVmId(attackboxSession.session_id);
      return;
    }
    setShowOsModal(true);
  };

  const handleStartTerminal = async () => {
    setStartingTerminal(true);
    try {
      // Browser attackbox: the web app asks the engine for a session. The
      // engine mounts the challenge's artefacts into /artifacts for the pod.
      const res = await axios.post(`${API}/attackbox/start`, {
        artifact_challenge_id: id,
      });

      if (res.data.success) {
        terminalDismissed.current = false;
        setTerminalVmId(res.data.session_id);
        setAttackboxSession({
          session_id: res.data.session_id,
          status: res.data.status,
          expires_at: res.data.expires_at,
        });
        setShowOsModal(false);
        toast.success("Browser attackbox started");
      }
    } catch (e) {
      console.error(e);
      toast.error("Failed to start the attackbox");
    } finally {
      setStartingTerminal(false);
    }
  };

  // Closing the terminal detaches it. The pod keeps running, like any normal
  // remote session; only the explicit Stop button destroys it.
  const handleDetachTerminal = () => {
    terminalDismissed.current = true;
    setTerminalVmId(null);
  };

  const handleExtendAttackbox = async () => {
    const sessionId = attackboxSession?.session_id || terminalVmId;
    if (!sessionId) return;
    try {
      const res = await axios.post(`${API}/attackbox/sessions/${sessionId}/extend`, {
        duration_minutes: 30,
      });
      if (res.data?.expires_at) {
        setAttackboxSession((prev: any) => ({ ...prev, expires_at: res.data.expires_at }));
        expiryWarned.current = false;
      }
      toast.success(`AttackBox extended by ${res.data?.extended_minutes ?? 30} minutes`);
    } catch (e) {
      console.error(e);
      toast.error(e?.response?.data?.detail || 'Failed to extend the attackbox');
    }
  };

  const handleStopAttackbox = async () => {
    const sessionId = attackboxSession?.session_id || terminalVmId;
    if (!sessionId) return;
    try {
      await axios.delete(`${API}/attackbox/sessions/${sessionId}`);
      setAttackboxSession(null);
      setTerminalVmId(null);
      toast.info("AttackBox stopped");
    } catch (e) {
      console.error(e);
      toast.error("Failed to stop the attackbox");
    }
  };
  useEffect(() => {
    if (startingDocker) {
      sessionStorage.setItem(`docker-starting-${id}`, 'true');
    } else {
      sessionStorage.removeItem(`docker-starting-${id}`);
    }
  }, [startingDocker, id]);

  useEffect(() => {
    fetchChallenge();
    fetchArtifacts();
    // Check for existing docker session - backend is the source of truth
    // This works even after logout/login since state is in the database
    checkExistingSession();
  }, [id]);

  // Poll for session status while starting
  useEffect(() => {
    if (!startingDocker) return;

    let cancelled = false;
    let pollCount = 0;
    const maxPolls = 60; // 3 minutes max (60 * 3s)

    const pollInterval = setInterval(async () => {
      if (cancelled) return;
      pollCount++;

      try {
        const response = await axios.get(`${API}/docker/challenge-session/${id}`);
        if (!cancelled && response.data) {
          if (response.data.status === 'running' && response.data.target_ip) {
            // Instance is fully ready - only show toast if we didn't already have it
            if (!dockerInstance?.target_ip) {
              toast.success('Instance is ready!');
            }
            setDockerInstance(response.data);
            setDockerStatus('running');
            setStartingDocker(false);
          } else if (response.data.status === 'pending') {
            setDockerStatus('pending');
            // Still starting - keep polling
          } else if (response.data?.status && TERMINAL_SESSION_STATUSES.has(response.data.status)) {
            setDockerInstance(null);
            setDockerStatus(response.data.status);
            setStartingDocker(false);
          } else if (pollCount >= maxPolls) {
            // Timeout after 3 minutes
            setStartingDocker(false);
            setDockerStatus('none');
            toast.error('Instance startup timed out. Please try again.');
          }
        }
      } catch (error) {
        // Keep polling unless we've exceeded max attempts
        if (pollCount >= maxPolls) {
          setStartingDocker(false);
          setDockerStatus('none');
          toast.error('Failed to verify instance status');
        }
      }
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(pollInterval);
    };
  }, [startingDocker, id]);

  const handleShare = () => {
    const url = window.location.href;
    if (navigator.share) {
      navigator.share({
        title: `${challenge?.title || 'Challenge'} - RLabZ CTF`,
        text: `Think you can solve this? Check out ${challenge?.title} on RLabZ CTF!`,
        url: url
      }).catch(err => {
        navigator.clipboard.writeText(url);
        toast.success("Link copied to clipboard!");
      });
    } else {
      navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard!");
    }
  };

  // Tracks the longest TTL seen for the current pod so the progress bar shows
  // remaining time as a fraction of the TTL, and grows when the TTL is extended.
  // The participant session API exposes expires_at but no start time, so the
  // lab's elapsed share is measured against the standard 60-minute session.
  const SESSION_DEFAULT_SECONDS = 3600;
  const ttlTotalRef = useRef(0);
  const ttlRemainingSecs = remainingTime.mins * 60 + remainingTime.secs;
  const ttlTotalSecs = Math.max(SESSION_DEFAULT_SECONDS, ttlTotalRef.current);
  const ttlElapsedPct = Math.min(100, Math.max(0, 100 - (ttlRemainingSecs / ttlTotalSecs) * 100));
  // AttackBox exposes created_at + expires_at, so its total comes from the API.
  const attackboxTotalSecs =
    attackboxSession?.created_at && attackboxSession?.expires_at
      ? Math.max(60, (new Date(attackboxSession.expires_at).getTime() - new Date(attackboxSession.created_at).getTime()) / 1000)
      : SESSION_DEFAULT_SECONDS;
  const attackboxRemainingSecs = attackboxRemaining.mins * 60 + attackboxRemaining.secs;
  const attackboxElapsedPct = Math.min(100, Math.max(0, 100 - (attackboxRemainingSecs / attackboxTotalSecs) * 100));
  const ttlSessionRef = useRef<string | null>(null);

  useEffect(() => {
    if (!dockerInstance?.session_id || !dockerInstance?.expires_at) {
      ttlSessionRef.current = null;
      return;
    }
    if (ttlSessionRef.current !== dockerInstance.session_id) {
      ttlSessionRef.current = dockerInstance.session_id;
    }
  }, [dockerInstance?.session_id, dockerInstance?.expires_at]);

  // Seed the session length once per instance from the API expiry. Extensions
  // grow it in step with expires_at so the ring moves back instead of resetting.
  useEffect(() => {
    if (!dockerInstance?.expires_at) {
      ttlTotalRef.current = 0;
      return;
    }
    if (ttlTotalRef.current === 0) {
      const remaining = Math.max(0, (new Date(dockerInstance.expires_at).getTime() - Date.now()) / 1000);
      ttlTotalRef.current = Math.max(SESSION_DEFAULT_SECONDS, remaining);
    }
  }, [dockerInstance?.expires_at]);

  // Timer to update remaining time with seconds
  useEffect(() => {
    if (!dockerInstance?.expires_at) return;

    const calculateTime = () => {
      const diff = new Date(dockerInstance.expires_at).getTime() - Date.now();
      const totalSecs = Math.max(0, Math.floor(diff / 1000));
      const mins = Math.floor(totalSecs / 60);
      const secs = totalSecs % 60;
      setRemainingTime({ mins, secs });

      if (diff <= 0) {
        setDockerInstance(null);
        setDockerStatus('expired');
      }
    };

    const interval = setInterval(calculateTime, 1000);
    calculateTime();
    return () => clearInterval(interval);
  }, [dockerInstance?.expires_at]);

  // Keep UI in sync if instance was auto-terminated externally
  useEffect(() => {
    if (!dockerInstance?.session_id || !id || startingDocker || stoppingDocker) return;

    let cancelled = false;
    const iv = setInterval(async () => {
      try {
        const response = await axios.get(`${API}/docker/challenge-session/${id}`);
        if (cancelled) return;

        if (response.data?.status === 'running' && response.data?.session_id) {
          setDockerStatus('running');
          setDockerInstance((prev) => {
            if (!prev) return response.data;
            if (
              prev.session_id !== response.data.session_id ||
              prev.target_ip !== response.data.target_ip ||
              prev.expires_at !== response.data.expires_at
            ) {
              return response.data;
            }
            return prev;
          });
        } else if (response.data?.status === 'pending') {
          setDockerStatus('pending');
          setStartingDocker(true);
        } else {
          setDockerInstance(null);
          setDockerStatus(response.data?.status || 'none');
          setStartingDocker(false);
        }
      } catch {
        // Keep existing UI state on transient network errors
      }
    }, 10000);

    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [dockerInstance?.session_id, id, startingDocker, stoppingDocker]);

  const fetchChallenge = async () => {
    try {
      const response = await axios.get(`${API}/challenges/${id}`);
      setChallenge(response.data);

      if (response.data.user_progress) {
        setUnlockedHints(response.data.user_progress.hints_used || []);
        setSolvedQuestions(response.data.user_progress.solved_questions || []);
      }
    } catch (error) {
      toast.error('Failed to load challenge');
      navigate('/challenges');
    }
  };

  const fetchArtifacts = async () => {
    try {
      const response = await axios.get(`${API}/challenges/${id}/artifacts`);
      setArtifacts(response.data);
    } catch (error) {
      console.error('Failed to fetch artifacts', error);
    }
  };

  const handleSubmitFlag = async (e) => {
    e.preventDefault();
    if (!flagInput.trim()) return;

    setSubmitting(true);
    setSubmitResult(null);

    try {
      const response = await axios.post(`${API}/submit`, {
        challenge_id: id,
        flag: flagInput
      });

      if (response.data.correct) {
        setSubmitResult('correct');
        toast.success(`${response.data.message} (+${response.data.points} points)`);
        fetchChallenge();
        setFlagInput('');

        // Auto-stop the instance if running (save resources after solving)
        if (dockerInstance?.session_id) {
          try {
            await axios.delete(`${API}/docker/stop/${dockerInstance.session_id}`);
            setDockerInstance(null);
            toast.info('Lab instance stopped - challenge complete! 🎉');
          } catch (e) {
            // Instance might already be stopped
          }
        }
      } else {
        setSubmitResult('incorrect');
        toast.error(response.data.message);
      }
    } catch (error) {
      toast.error('Failed to submit flag');
    } finally {
      setSubmitting(false);
      setTimeout(() => setSubmitResult(null), 2000);
    }
  };

  const handleSubmitQuestion = async (questionIndex) => {
    const flagValue = questionInputs[questionIndex];
    if (!flagValue?.trim()) return;

    setSubmittingQuestion(questionIndex);

    try {
      const response = await axios.post(`${API}/submit-question`, {
        challenge_id: id,
        question_index: questionIndex,
        flag: flagValue
      });

      if (response.data.correct) {
        toast.success(`Correct! (+${response.data.points} points)`);
        setSolvedQuestions(prev => [...prev, questionIndex]);
        setQuestionInputs(prev => ({ ...prev, [questionIndex]: '' }));
        fetchChallenge();
      } else {
        toast.error('Incorrect answer');
      }
    } catch (error) {
      toast.error('Failed to submit answer');
    } finally {
      setSubmittingQuestion(null);
    }
  };

  const handleUnlockHint = async (hintIndex) => {
    try {
      const response = await axios.post(`${API}/hints`, {
        challenge_id: id,
        hint_index: hintIndex
      });

      if (!response.data.already_unlocked) {
        toast.success('Hint unlocked!');
      }

      setUnlockedHints([...new Set([...unlockedHints, hintIndex])]);
    } catch (error) {
      toast.error('Failed to unlock hint');
    }
  };

  const checkExistingSession = async () => {
    console.log('[Nexus] Checking existing session for challenge:', id);
    try {
      const response = await axios.get(`${API}/docker/challenge-session/${id}`);
      console.log('[Nexus] Session check response:', response.data);

      if (response.data && response.data.status === 'running') {
        console.log('[Nexus] Found running session with IP:', response.data.target_ip);
        // Instance is running with IP
        if (response.data.target_ip) {
          setDockerInstance(response.data);
          setDockerStatus('running');
          setStartingDocker(false);
        } else {
          // Running but no IP yet - continue polling
          console.log('[Nexus] Session running but no IP yet - starting poll');
          setDockerStatus('pending');
          setStartingDocker(true);
        }
      } else if (response.data && response.data.status === 'pending') {
        console.log('[Nexus] Session pending - starting poll');
        setDockerStatus('pending');
        setStartingDocker(true);
      } else if (response.data?.status && TERMINAL_SESSION_STATUSES.has(response.data.status)) {
        setDockerInstance(null);
        setDockerStatus(response.data.status);
        setStartingDocker(false);
      } else {
        console.log('[Nexus] No active session found, status:', response.data?.status);
        setDockerStatus(response.data?.status || 'none');
      }
    } catch (error: any) {
      console.log('[Nexus] Session check error:', error.response?.status, error.message);
    }
  };

  const handleStartDocker = async () => {
    if (!challenge?.docker_image && !challenge?.has_docker && !challenge?.is_multi_container) return;
    if (startingDocker) return; // Prevent double-clicks

    // Set loading state IMMEDIATELY for instant visual feedback
    setStartingDocker(true);

    // First check if there's already a running instance
    try {
      const existingCheck = await axios.get(`${API}/docker/challenge-session/${id}`);
      if (existingCheck.data && existingCheck.data.status === 'running' && existingCheck.data.target_ip) {
        setDockerInstance(existingCheck.data);
        setDockerStatus('running');
        setStartingDocker(false);
        toast.info('Instance already running!');
        return;
      }
    } catch (e) {
      // No existing session, proceed to start
    }

    // Fire the start request but don't wait for full response
    // The polling mechanism will pick up the result
    try {
      // Use a short timeout - if the backend responds quickly, great!
      // Otherwise, polling will handle it
      const response = await axios.post(`${API}/docker/start/${id}`, {}, { timeout: 15000 });
      if (response.data && response.data.status === 'running' && response.data.target_ip) {
        // Immediate success - instance started quickly (cached or fast provision)
        setDockerInstance(response.data);
        setDockerStatus('running');
        setStartingDocker(false);
        toast.success('Instance is ready!');
        return;
      }
      // If we get here, session was started but still provisioning - polling will handle it
    } catch (error: any) {
      // Only show error for non-timeout errors
      // Timeouts are expected since provisioning takes 1-2 minutes
      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        // Timeout is expected - polling will continue checking
        console.log('[Nexus] Initial request timed out - polling will continue');
      } else if (error.response?.status === 429) {
        setStartingDocker(false);
        setDockerStatus('none');
        toast.error(error.response?.data?.detail || 'Please wait before starting another instance');
      } else if (error.response?.status === 503) {
        setStartingDocker(false);
        setDockerStatus('none');
        toast.error(error.response?.data?.detail || 'Container service unavailable. Please try again later.');
      } else if (error.response?.status >= 400 && error.response?.status < 500) {
        // Client errors should stop polling
        setStartingDocker(false);
        setDockerStatus('none');
        toast.error(error.response?.data?.detail || 'Failed to start instance');
      } else {
        // Network/server errors - keep polling as backend might still be processing
        console.log('[Nexus] Request error, polling will continue:', error.message);
      }
    }
  };

  const handleStopDocker = async () => {
    if (!dockerInstance?.session_id) return;

    setStoppingDocker(true);
    try {
      await axios.delete(`${API}/docker/stop/${dockerInstance.session_id}`);
      setDockerInstance(null);
      setDockerStatus('stopped');
      toast.success('Instance stopped');
    } catch (error: any) {
      // If 404, the instance is already gone
      if (error.response?.status === 404) {
        setDockerInstance(null);
        setDockerStatus('terminated');
        toast.info('Instance already terminated');
      } else {
        toast.error('Failed to stop instance');
      }
    } finally {
      setStoppingDocker(false);
    }
  };

  const handleExtendDocker = async () => {
    if (!dockerInstance?.session_id) return;

    setExtendingDocker(true);
    try {
      const response = await axios.post(`${API}/docker/extend/${dockerInstance.session_id}`);
      // Backend now returns expires_at directly
      const newExpiresAt = response.data.expires_at;
      if (newExpiresAt) {
        const previousExpiry = dockerInstance.expires_at ? new Date(dockerInstance.expires_at).getTime() : 0;
        const addedSeconds = previousExpiry
          ? Math.max(0, (new Date(newExpiresAt).getTime() - previousExpiry) / 1000)
          : 1800;
        ttlTotalRef.current += addedSeconds;
        setDockerInstance(prev => ({ ...prev, expires_at: newExpiresAt }));
        toast.success('Extended by 30 minutes');
      } else {
        toast.warning('Extension applied but could not refresh timer');
      }
    } catch (error: any) {
      if (error.response?.status === 403) {
        toast.error('Extension available when less than 30 minutes remain on timer');
      } else if (error.response?.status === 404) {
        toast.error('Session expired or not found. Please start a new instance.');
        setDockerInstance(null);
        setDockerStatus('expired');
      } else {
        toast.error(error.response?.data?.detail || 'Extension failed - try again later');
      }
    } finally {
      setExtendingDocker(false);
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

  const getTotalPoints = () => {
    let total = challenge?.points || 0;
    if (challenge?.questions) {
      total += challenge.questions.reduce((sum, q) => sum + (q.points || 0), 0);
    }
    return total;
  };

  const getDockerStatusLabel = () => {
    switch (dockerStatus) {
      case 'pending':
        return 'Pending';
      case 'expired':
        return 'Expired';
      case 'stopped':
        return 'Stopped';
      case 'terminated':
        return 'Terminated';
      case 'running':
        return 'Running';
      default:
        return 'Stopped';
    }
  };

  if (!challenge) {
    return (
      <LoadingScreen label="Loading Challenge..." />
    );
  }

  const isSolved = challenge.user_progress?.solved;
  const pointsEarned = challenge.user_progress?.score_earned || 0;
  const difficulty = difficultyMeta(challenge.difficulty);

  // Render dedicated 3-pane Coding Arena for coding challenges
  if (challenge.is_coding_challenge || challenge.isCodingChallenge) {
    return (
      <Layout user={user} logout={logout} fullWidth>
        <div className="mb-2.5 px-1">
          <M3eButton variant="text" onClick={() => navigate('/challenges')}>
            Back to Challenges
          </M3eButton>
        </div>
        <CodingArenaView challenge={challenge} user={user} onRefreshChallenge={fetchChallenge} />
      </Layout>
    );
  }

  return (
    <Layout user={user} logout={logout}>
      {/* Breadcrumbs / Back */}
      <div className="mb-5 flex items-center justify-between gap-3">
        <M3eButton variant="text" onClick={() => navigate('/challenges')}>
          <SymbolIcon slot="icon" name="arrow_back" className="text-[18px]" />
          Back to Challenges
        </M3eButton>
      </div>

      <div className={`relative grid gap-4 lg:gap-6 ${terminalVmId ? 'grid-cols-1 lg:grid-cols-2' : 'lg:grid-cols-12 lg:gap-8'}`}>

        {/* Main Content Column */}
        <div className={`min-w-0 space-y-6 transition-all duration-300 ${terminalVmId ? 'lg:h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-2 scrollbar-thin' : 'lg:col-span-8'}`}>

          {/* Hero header */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="overflow-hidden rounded-3xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] shadow-sm"
          >
            {isSolved && (
              <div
                className="flex flex-wrap items-center gap-2 border-b border-[var(--m3e-outline-variant)]/30 px-6 py-3 sm:px-8"
                style={{ backgroundColor: 'var(--m3e-tertiary-container)', color: 'var(--m3e-on-tertiary-container)' }}
              >
                <SymbolIcon name="verified" className="text-[20px]" />
                <span className="text-sm font-semibold uppercase tracking-wide">Challenge complete</span>
                <span className="ml-auto font-mono text-sm font-bold">+{pointsEarned} PTS</span>
              </div>
            )}

            <div className="p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    {challenge.category_name && (
                      <M3eBadge style={badgeTone('var(--app-surface-2)', 'var(--m3e-on-surface-variant)')}>
                        <span className="inline-flex items-center gap-1.5">
                          <SymbolIcon name="category" className="text-[14px]" />
                          {challenge.category_name}
                        </span>
                      </M3eBadge>
                    )}
                    <M3eBadge style={badgeTone(difficulty.container, difficulty.color)}>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: difficulty.dot }} />
                        {difficulty.label}
                      </span>
                    </M3eBadge>
                    {isSolved && (
                      <M3eBadge style={badgeTone('var(--m3e-primary-container)', 'var(--m3e-on-primary-container)')}>
                        <span className="inline-flex items-center gap-1.5">
                          <SymbolIcon name="check_circle" className="text-[14px]" />
                          Solved
                        </span>
                      </M3eBadge>
                    )}
                  </div>

                  <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-[var(--m3e-on-surface)] sm:text-3xl lg:text-4xl">
                    {challenge.title}
                  </h1>
                </div>

                <M3eButton variant="text" onClick={handleShare} className="shrink-0">
                  <SymbolIcon slot="icon" name="share" className="text-[18px]" />
                  Share
                </M3eButton>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[var(--m3e-on-surface-variant)]">
                <span className="inline-flex items-center gap-1.5">
                  <SymbolIcon name="emoji_events" className="text-[18px] text-[var(--m3e-primary)]" />
                  <span className="font-semibold text-[var(--m3e-on-surface)]">{getTotalPoints()} points</span>
                </span>
                <span className="hidden h-1 w-1 rounded-full bg-[var(--m3e-outline-variant)] sm:block" />
                <span className="inline-flex items-center gap-1.5">
                  <SymbolIcon name="group" className="text-[18px]" />
                  {challenge.solves} solves
                </span>
                {challenge.author && (
                  <>
                    <span className="hidden h-1 w-1 rounded-full bg-[var(--m3e-outline-variant)] sm:block" />
                    <span className="inline-flex items-center gap-1.5">
                      <SymbolIcon name="person" className="text-[18px]" />
                      by <span className="font-medium text-[var(--m3e-on-surface)]">{challenge.author}</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="border-t border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]/50 px-6 py-6 sm:px-8">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--m3e-on-surface-variant)]">
                Challenge brief
              </p>
              <div
                className="markdown-body font-sans text-base leading-relaxed text-[var(--m3e-on-surface-variant)]"
                dangerouslySetInnerHTML={renderMarkdown(challenge.description || '')}
              />
            </div>
          </motion.div>

          {/* Lab Environment */}
          {(challenge.docker_image || challenge.has_docker || challenge.is_multi_container) && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="overflow-hidden rounded-3xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] shadow-sm"
              style={darkPanelStyle}
            >
              <div className="flex items-center justify-between gap-3 border-b border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]/50 px-6 py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                    <SymbolIcon name="deployed_code" className="text-[20px]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold text-[var(--m3e-on-surface)]">Lab Environment</h2>
                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Private instance for this challenge</p>
                  </div>
                </div>
                {dockerInstance && (
                  <M3eBadge style={badgeTone('var(--m3e-secondary-container)', 'var(--m3e-on-secondary-container)')}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--m3e-primary)]" />
                      {getDockerStatusLabel()}
                    </span>
                  </M3eBadge>
                )}
              </div>

              <div className="space-y-4 p-6">
                {!dockerInstance && !startingDocker && dockerStatus !== 'none' && (
                  <M3eCallout variant="secondary">
                    <SymbolIcon slot="icon" name="info" />
                    Lab status: <span className="font-semibold">{getDockerStatusLabel()}</span>
                  </M3eCallout>
                )}
                {startingDocker && (
                  <M3eCallout variant="secondary">
                    <SymbolIcon slot="icon" name="hourglass_top" />
                    Lab status: <span className="font-semibold">Pending</span>
                  </M3eCallout>
                )}
                {!dockerInstance ? (
                  <div className="space-y-5">
                    <p className="text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">
                      {startingDocker
                        ? "Preparing your lab environment - the machine IP will appear in a minute."
                        : 'Start a private lab instance to access the challenge environment.'}
                    </p>
                    <div className="flex items-center gap-3 rounded-2xl bg-[var(--m3e-secondary-container)]/60 p-4 text-xs leading-relaxed text-[var(--m3e-on-secondary-container)]">
                      <SymbolIcon name="vpn_lock" className="shrink-0 text-[16px] leading-none" />
                      <span className="min-w-0">
                        This instance can only be accessed through our VPN. Download your configuration{' '}
                        <a href="/access" className="font-bold underline">here</a>.
                      </span>
                    </div>
                    <M3eButton variant="filled" onClick={handleStartDocker} disabled={startingDocker} className="w-full sm:w-auto">
                      <SymbolIcon slot="icon" name={startingDocker ? 'progress_activity' : 'play_arrow'} className="text-[16px]" />
                      {startingDocker ? 'Initializing...' : 'Start Instance'}
                    </M3eButton>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] p-4">
                      <div className="flex items-center justify-between gap-4">
                        <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
                          <div className="min-w-0">
                            <p className="mb-1 text-xs uppercase text-[var(--m3e-on-surface-variant)]">Target IP</p>
                            <div className="flex flex-wrap items-center gap-1">
                              {dockerInstance.target_ip ? (
                                <>
                                  <p
                                    className="cursor-pointer break-all font-mono text-lg font-bold text-[var(--m3e-on-surface)] transition-colors hover:text-[var(--m3e-on-surface-variant)]"
                                    onClick={() => {
                                      navigator.clipboard.writeText(dockerInstance.target_ip);
                                      toast.success('IP copied!');
                                    }}
                                  >
                                    {dockerInstance.target_ip}
                                  </p>
                                  <M3eButton
                                    variant="text"
                                    onClick={() => {
                                      navigator.clipboard.writeText(dockerInstance.target_ip);
                                      toast.success('IP copied!');
                                    }}
                                  >
                                    <SymbolIcon slot="icon" name="content_copy" className="text-[16px]" />
                                    Copy
                                  </M3eButton>
                                </>
                              ) : (
                                <div className="flex items-center gap-2 text-[var(--m3e-on-surface-variant)]">
                                  <span slot="icon" className="inline-flex"><M3eLoadingIndicator style={{ '--m3e-loading-indicator-active-indicator-size': '16px' } as CSSProperties} /></span>
                                  <span className="text-sm font-medium">Pending...</span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div>
                            <p className="mb-1 text-xs uppercase text-[var(--m3e-on-surface-variant)]">Expires At</p>
                            <div className="flex flex-wrap items-baseline gap-2">
                              <p className={`font-mono text-lg font-bold ${remainingTime.mins < 20 ? 'text-[var(--m3e-error)]' : 'text-[var(--m3e-on-surface)]'}`}>
                                {dockerInstance.expires_at ? new Date(dockerInstance.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'N/A'}
                              </p>
                              <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                                ({remainingTime.mins}m {remainingTime.secs}s)
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="relative h-16 w-16 shrink-0">
                          <M3eCircularProgressIndicator
                            value={ttlElapsedPct}
                            max={100}
                            variant={ttlElapsedPct >= 15 ? 'wavy' : 'flat'}
                            style={{ width: '64px', height: '64px' } as CSSProperties}
                          />
                          <span className="pointer-events-none absolute inset-0 grid place-items-center font-mono text-[10px] font-bold text-[var(--m3e-on-surface)]">
                            {Math.round(ttlElapsedPct)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <M3eButton
                        variant="outlined"
                        onClick={handleStopDocker}
                        disabled={stoppingDocker}
                      >
                        {stoppingDocker ? (
                          <span slot="icon" className="inline-flex"><M3eLoadingIndicator style={{ '--m3e-loading-indicator-active-indicator-size': '16px' } as CSSProperties} /></span>
                        ) : (
                          <SymbolIcon slot="icon" name="stop_circle" className="text-[16px]" />
                        )}
                        Stop Instance
                      </M3eButton>
                      {/* Always show extend button when instance is running */}
                      <M3eButton
                        variant="tonal"
                        onClick={handleExtendDocker}
                        disabled={extendingDocker}
                      >
                        {extendingDocker ? (
                          <span slot="icon" className="inline-flex"><M3eLoadingIndicator style={{ '--m3e-loading-indicator-active-indicator-size': '16px' } as CSSProperties} /></span>
                        ) : (
                          <SymbolIcon slot="icon" name="schedule" className="text-[16px]" />
                        )}
                        Extend +30m
                      </M3eButton>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* Challenge Artifacts */}
          {artifacts && artifacts.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="overflow-hidden rounded-3xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] shadow-sm"
              style={darkPanelStyle}
            >
              <div className="flex items-center justify-between gap-3 border-b border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]/50 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]">
                    <SymbolIcon name="attach_file" className="text-[20px]" />
                  </div>
                  <h2 className="font-semibold text-[var(--m3e-on-surface)]">Challenge artifacts</h2>
                </div>
                <M3eBadge>{artifacts.length} {artifacts.length === 1 ? 'file' : 'files'}</M3eBadge>
              </div>

              <div className="p-6">
                <p className="mb-5 text-sm text-[var(--m3e-on-surface-variant)]">
                  The following files are provided for this challenge. Download them to analyze and find the flag.
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {artifacts.map((art) => (
                    <div
                      key={art.id}
                      className="group flex items-center gap-3 rounded-2xl border border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)] p-4 transition-colors hover:border-[var(--m3e-primary)]/30 hover:bg-[var(--m3e-surface)]"
                    >
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] text-[var(--m3e-on-surface-variant)] transition-colors group-hover:text-[var(--m3e-primary)]">
                        <SymbolIcon name="description" className="text-[22px]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[var(--m3e-on-surface)]">{art.filename}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="rounded bg-[var(--app-surface-2)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--m3e-on-surface-variant)]">
                            {(art.file_size / 1024).toFixed(1)} KB
                          </span>
                          <span className="text-[11px] font-medium text-[var(--m3e-on-surface-variant)]">
                            {art.mime_type?.split('/')[1]?.toUpperCase() || 'DATA'}
                          </span>
                        </div>
                      </div>
                      <a
                        href={`${API}/artifacts/download/${art.id}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Download ${art.filename}`}
                        title="Download artifact"
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[var(--m3e-on-surface-variant)] transition-colors hover:bg-[var(--app-surface-2)] hover:text-[var(--m3e-primary)]"
                      >
                        <SymbolIcon name="download" className="text-[20px]" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* Questions */}
          {challenge.questions && challenge.questions.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                <SymbolIcon name="checklist" className="text-[20px] text-[var(--m3e-on-surface)]" />
                <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">Tasks</h2>
                <M3eBadge className="ml-auto">{challenge.questions.length}</M3eBadge>
              </div>

              <div className="space-y-3">
                {challenge.questions.map((question, idx) => {
                  const isQuestionSolved = solvedQuestions.includes(idx);
                  return (
                    <M3eCard key={idx} variant="outlined" className={isQuestionSolved ? 'm3e-card-tonal' : ''}>
                      <div className="p-5 sm:p-6">
                        <div className="mb-4 flex items-start gap-3">
                          <div
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-bold ${
                              isQuestionSolved
                                ? 'bg-[var(--m3e-tertiary-container)] text-[var(--m3e-on-tertiary-container)]'
                                : 'bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)]'
                            }`}
                          >
                            {isQuestionSolved ? <SymbolIcon name="check" className="text-[20px]" /> : idx + 1}
                          </div>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <p className="font-semibold text-[var(--m3e-on-surface)]">{question.question}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-[var(--m3e-on-surface-variant)]">{question.points} PTS</span>
                              {isQuestionSolved && (
                                <M3eBadge style={badgeTone('var(--m3e-tertiary-container)', 'var(--m3e-on-tertiary-container)')}>
                                  Solved
                                </M3eBadge>
                              )}
                            </div>
                          </div>
                        </div>

                        {!isQuestionSolved && (
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:pl-12">
                            <M3eFormField variant="outlined" className="flex-1">
                              <input
                                placeholder="Answer..."
                                value={questionInputs[idx] || ''}
                                onChange={(e) => setQuestionInputs(prev => ({ ...prev, [idx]: e.target.value }))}
                                className="w-full bg-transparent px-3 py-3 text-sm text-[var(--m3e-on-surface)] outline-none placeholder:text-[var(--m3e-on-surface-variant)]"
                              />
                            </M3eFormField>
                            <M3eButton
                              onClick={() => handleSubmitQuestion(idx)}
                              disabled={submittingQuestion === idx || !questionInputs[idx]?.trim()}
                            >
                              {submittingQuestion === idx ? (
                                <InlineLoading />
                              ) : (
                                <>
                                  <SymbolIcon slot="icon" name="send" className="text-[16px]" />
                                  Submit
                                </>
                              )}
                            </M3eButton>
                          </div>
                        )}
                      </div>
                    </M3eCard>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main Flag Submission */}
          {(challenge.has_main_flag !== false) && (
            <div className="overflow-hidden rounded-3xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] shadow-sm" style={darkPanelStyle}>
              <div className="flex items-center gap-3 border-b border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]/50 px-6 py-4">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                  <SymbolIcon name="flag" className="text-[20px]" />
                </div>
                <div>
                  <h2 className="font-semibold text-[var(--m3e-on-surface)]">Submit Flag</h2>
                  <p className="text-xs text-[var(--m3e-on-surface-variant)]">Found it? Drop the final flag here.</p>
                </div>
              </div>

              <div className="p-6">
                <form onSubmit={handleSubmitFlag} className="space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <input
                      value={flagInput}
                      onChange={(e) => setFlagInput(e.target.value)}
                      disabled={isSolved || submitting}
                      className="h-12 w-full rounded-xl border border-[var(--m3e-outline-variant)]/50 bg-[var(--app-surface-2)] px-5 font-mono text-sm tracking-wide text-[var(--m3e-on-surface)] outline-none transition-colors placeholder:text-[var(--m3e-on-surface-variant)] focus:border-[var(--m3e-primary)] focus:ring-2 focus:ring-[var(--m3e-primary)]/20 disabled:opacity-60 sm:flex-1"
                      data-testid="flag-input"
                    />
                    <M3eButton
                      variant="filled"
                      onClick={(e) => { e.preventDefault(); handleSubmitFlag(e); }}
                      disabled={isSolved || submitting || !flagInput.trim()}
                      className="h-12 sm:min-w-[170px]"
                      data-testid="submit-flag-button"
                    >
                      {submitting ? (
                        <InlineLoading />
                      ) : (
                        <>
                          <SymbolIcon slot="icon" name="send" className="text-[16px]" />
                          Submit Flag
                        </>
                      )}
                    </M3eButton>
                  </div>
                  {submitResult === 'correct' && (
                    <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 pl-1 font-semibold text-[var(--m3e-primary)]">
                      <SymbolIcon name="check_circle" className="text-[18px]" /> Flag accepted! Well done.
                    </motion.p>
                  )}
                  {submitResult === 'incorrect' && (
                    <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 pl-1 font-semibold text-[var(--m3e-error)]">
                      <SymbolIcon name="cancel" className="text-[18px]" /> Incorrect flag. Try again.
                    </motion.p>
                  )}
                </form>
              </div>
            </div>
          )}

        </div>


        {/* Terminal Column */}
        {terminalVmId && (
          <div className="flex min-h-0 flex-col gap-3 lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)]">
            {attackboxSession?.expires_at && (
              <div className="rounded-2xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] px-4 py-3 text-xs shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--m3e-on-surface)]">
                    <SymbolIcon name="timer" className="text-[16px] text-[var(--m3e-primary)]" />
                    AttackBox · {attackboxRemaining.mins}m {String(attackboxRemaining.secs).padStart(2, '0')}s left
                  </span>
                  {attackboxRemaining.mins < 5 && (
                    <M3eBadge style={badgeTone('var(--m3e-error-container)', 'var(--m3e-on-error-container)')}>
                      Expiring soon
                    </M3eBadge>
                  )}
                  {attackboxRemaining.mins < EXTEND_WINDOW_MINUTES ? (
                    <M3eButton variant="text" onClick={handleExtendAttackbox}>
                      <SymbolIcon slot="icon" name="schedule" className="text-[16px]" />
                      Extend +30m
                    </M3eButton>
                  ) : (
                    <span className="text-[var(--m3e-on-surface-variant)]" title={`Extend opens in the last ${EXTEND_WINDOW_MINUTES} minutes`}>
                      Extend opens in {attackboxRemaining.mins - EXTEND_WINDOW_MINUTES}m
                    </span>
                  )}
                </div>
                <M3eLinearProgressIndicator
                  value={attackboxElapsedPct}
                  max={100}
                  variant={attackboxElapsedPct >= 10 ? 'wavy' : 'flat'}
                  style={{ '--m3e-linear-progress-indicator-thickness': '4px', marginTop: '8px' } as CSSProperties}
                />
              </div>
            )}
            {/* The terminal keeps its own dark surface; only the chrome around it is M3E. */}
            <div className="min-h-[420px] flex-1 overflow-hidden rounded-2xl bg-[#0b0b0b] lg:min-h-0">
              <TerminalComponent
                vmId={terminalVmId}
                onClose={handleDetachTerminal}
              />
            </div>
          </div>
        )}

        {/* Sidebar Column - hidden while the terminal is open to give it the space */}
        {!terminalVmId && (
          <div className="space-y-6 lg:col-span-4">

            {/* Browser AttackBox Launch Card - hidden when the challenge opts out */}
            {challenge.allow_attackbox !== false && (
              <M3eCard variant="outlined" className="m3e-card-tonal overflow-hidden">
                <div className="p-6">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                      <SymbolIcon name="terminal" className="text-[22px]" />
                    </div>
                    <M3eBadge style={badgeTone('var(--m3e-tertiary-container)', 'var(--m3e-on-tertiary-container)')}>
                      AttackBox
                    </M3eBadge>
                  </div>

                  <h3 className="text-lg font-bold text-[var(--m3e-on-surface)]">Internal Terminal</h3>
                  <p className="mb-5 mt-1 text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">
                    Launch a pro-grade Kali Linux environment directly in your browser. No VPN required.
                  </p>

                  {attackboxSession?.session_id ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--m3e-primary)]">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--m3e-primary)]" />
                          Running
                        </span>
                        {attackboxSession.expires_at ? (
                          <span className="font-mono text-[var(--m3e-on-surface-variant)]">
                            {attackboxRemaining.mins}m {String(attackboxRemaining.secs).padStart(2, '0')}s left
                          </span>
                        ) : (
                          <span className="font-mono text-[var(--m3e-on-surface-variant)]">TTL from the engine</span>
                        )}
                      </div>
                      {attackboxSession.expires_at && (
                        <M3eLinearProgressIndicator
                          value={attackboxElapsedPct}
                          max={100}
                          variant={attackboxElapsedPct >= 10 ? 'wavy' : 'flat'}
                          style={{ '--m3e-linear-progress-indicator-thickness': '4px', marginBottom: '12px' } as CSSProperties}
                        />
                      )}
                      <div className="flex flex-wrap gap-2">
                        <M3eButton variant="filled" onClick={handleOpenTerminalModal}>
                          <SymbolIcon slot="icon" name="terminal" className="text-[16px]" />
                          {terminalVmId ? 'Terminal Open' : 'Reconnect'}
                        </M3eButton>
                        {attackboxRemaining.mins < EXTEND_WINDOW_MINUTES && (
                          <M3eButton variant="tonal" onClick={handleExtendAttackbox}>
                            <SymbolIcon slot="icon" name="schedule" className="text-[16px]" />
                            +30m
                          </M3eButton>
                        )}
                        <M3eButton variant="outlined" onClick={handleStopAttackbox}>
                          <SymbolIcon slot="icon" name="stop_circle" className="text-[16px]" />
                          Stop
                        </M3eButton>
                      </div>
                    </div>
                  ) : (
                    <M3eButton variant="filled" onClick={handleOpenTerminalModal}>
                      <SymbolIcon slot="icon" name="play_arrow" className="text-[16px]" />
                      Launch Terminal
                    </M3eButton>
                  )}
                </div>
              </M3eCard>
            )}

            {/* Intel / Hints Card */}
            <div className="overflow-hidden rounded-3xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] shadow-sm lg:sticky lg:top-24">
              <div className="flex items-center gap-3 border-b border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]/50 px-5 py-4">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]">
                  <SymbolIcon name="lightbulb" className="text-[20px]" />
                </div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--m3e-on-surface)]">Hints</h2>
                {challenge.hints?.length > 0 && (
                  <M3eBadge className="ml-auto">{challenge.hints.length}</M3eBadge>
                )}
              </div>

              {challenge.hints && challenge.hints.length > 0 ? (
                <div className="divide-y divide-[var(--m3e-outline-variant)]/30">
                  {challenge.hints.map((hint, index) => {
                    const isVisible = visibleHints.includes(index);
                    return (
                      <div key={index} className="p-5">
                        <div
                          className="group flex cursor-pointer items-center justify-between gap-2"
                          onClick={() => {
                            if (isVisible) {
                              setVisibleHints(prev => prev.filter(i => i !== index));
                            } else {
                              setVisibleHints(prev => [...prev, index]);
                            }
                          }}
                        >
                          <span className="text-sm font-semibold text-[var(--m3e-on-surface)]">Hint #{index + 1}</span>
                          <M3eIconButton
                            variant="standard"
                            aria-label={isVisible ? 'Hide hint' : 'Show hint'}
                          >
                            <SymbolIcon name={isVisible ? 'visibility_off' : 'visibility'} className="text-[18px]" />
                          </M3eIconButton>
                        </div>

                        {isVisible && (
                          <div className="mt-3 rounded-xl border border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)] p-3 text-sm leading-relaxed text-[var(--m3e-on-surface)]">
                            {hint.text}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center">
                  <p className="text-sm italic text-[var(--m3e-on-surface-variant)]">No hints available for this challenge.</p>
                </div>
              )}
            </div>

            {/* Challenge IP for Docker challenges */}
            {(challenge.docker_image || challenge.has_docker || challenge.is_multi_container) && dockerInstance && (
              <div className="rounded-3xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] p-6 shadow-sm">
                <div className="mb-4 flex items-center gap-3">
                  <div className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]">
                    <SymbolIcon name="lan" className="text-[20px]" />
                  </div>
                  <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Challenge IP</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(dockerInstance.target_ip);
                    toast.success('IP copied!');
                  }}
                  className="w-full rounded-2xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] p-4 transition-colors hover:bg-[var(--app-surface-2)]"
                >
                  <p className="break-all text-center font-mono text-xl font-bold text-[var(--m3e-on-surface)]">{dockerInstance.target_ip}</p>
                  <p className="mt-1 text-center text-xs text-[var(--m3e-on-surface-variant)]">Tap to copy</p>
                </button>
                <div className="mt-4 flex items-center justify-between text-sm">
                  <span className="text-[var(--m3e-on-surface-variant)]">Time left:</span>
                  <span className={`font-mono font-medium ${remainingTime.mins < 20 ? 'text-[var(--m3e-error)]' : 'text-[var(--m3e-on-surface)]'}`}>
                    {remainingTime.mins}m {remainingTime.secs}s
                  </span>
                </div>
              </div>
            )}

            {/* Tags Card */}
            <div className="rounded-3xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] p-6 shadow-sm">
              <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">Challenge tags</h3>
              <div className="flex flex-wrap gap-1.5">
                {challenge.category_name && (
                  <span className="rounded-md border border-[var(--m3e-outline-variant)] px-2 py-0.5 font-mono text-[11px] text-[var(--m3e-on-surface-variant)]">
                    {challenge.category_name}
                  </span>
                )}
                <span className="rounded-md border border-[var(--m3e-outline-variant)] px-2 py-0.5 font-mono text-[11px] text-[var(--m3e-on-surface-variant)]">
                  {challenge.difficulty ? challenge.difficulty[0].toUpperCase() + challenge.difficulty.slice(1) : 'Unknown'}
                </span>
                {(challenge.docker_image || challenge.has_docker || challenge.is_multi_container) && (
                  <span className="rounded-md border border-[var(--m3e-outline-variant)] px-2 py-0.5 font-mono text-[11px] text-[var(--m3e-on-surface-variant)]">
                    Lab
                  </span>
                )}
              </div>
            </div>

          </div>
        )}

      </div>
      {/* OS Picker Modal */}
      <M3eDialog
        open={showOsModal}
        onClosed={() => setShowOsModal(false)}
        style={{
          '--m3e-dialog-min-width': 'min(480px, 92vw)',
          '--m3e-dialog-max-width': 'min(480px, 92vw)',
          '--m3e-dialog-container-color': '#FDF8FD',
          '--m3e-dialog-header-container-color': '#FDF8FD',
          '--m3e-dialog-shape': '28px',
        } as CSSProperties}
      >
        <span slot="header" className="text-xl font-bold text-[var(--m3e-on-surface)]">Start Terminal Environment</span>
        <p className="-mt-2 mb-5 text-sm text-[var(--m3e-on-surface-variant)]">Select an operating system to launch.</p>

        <div className="flex items-center gap-3 rounded-2xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--app-surface-1)] p-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
            <SymbolIcon name="terminal" className="text-[20px]" />
          </div>
          <div>
            <p className="font-bold text-[var(--m3e-on-surface)]">Browser Attackbox</p>
            <p className="text-xs text-[var(--m3e-on-surface-variant)]">The platform spins up a Linux environment you reach through a browser terminal.</p>
          </div>
        </div>

        <div className="mt-4 flex gap-3 rounded-2xl bg-[var(--m3e-secondary-container)] p-4 text-sm text-[var(--m3e-on-secondary-container)]">
          <SymbolIcon name="lightbulb" className="shrink-0 text-[20px]" />
          <p>Challenge files are mounted at <code className="font-mono">/artifacts</code> when the environment starts.</p>
        </div>

        <div slot="actions" className="flex justify-end gap-2">
          <M3eButton variant="text" onClick={() => setShowOsModal(false)}>Cancel</M3eButton>
          <M3eButton variant="filled" onClick={handleStartTerminal} disabled={startingTerminal}>
            {startingTerminal ? (
              <InlineLoading />
            ) : (
              <SymbolIcon slot="icon" name="play_arrow" className="text-[16px]" />
            )}
            Launch Environment
          </M3eButton>
        </div>
      </M3eDialog>

    </Layout>
  );
};

export default ChallengeDetail;
