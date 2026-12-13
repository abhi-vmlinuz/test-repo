import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import Icon from '@/components/Icon';
import { LoadingScreen, InlineLoading } from '@/components/Loading';
import { M3eCircularProgressIndicator, M3eLinearProgressIndicator } from '@m3e/react/progress-indicator';
import { M3eLoadingIndicator } from '@m3e/react/loading-indicator';
import { M3eFormField } from '@m3e/react/form-field';
import { M3eButton } from '@m3e/react/button';
import { M3eIconButton } from '@m3e/react/icon-button';
import { M3eDialog } from '@m3e/react/dialog';
import { Card, CardContent } from '@/components/M3eCompat';
import { Button } from '@/components/M3eCompat';
import { Input } from '@/components/M3eCompat';
import { Badge } from '@/components/M3eCompat';
import { M3eCallout } from '@m3e/react/callout';
import { ArrowLeft, Flag, Lightbulb, Play, CheckCircle2, Container, Sparkles, HelpCircle, Send, Terminal, Hash, ChevronRight, Trophy, X, RefreshCw, Square, Clock, FileText, Download, Paperclip, Eye, EyeOff, Share2 } from '@/components/MaterialIcons';
import { motion } from 'framer-motion';
import TerminalComponent from '@/components/TerminalComponent';
import BetaFeature from '@/components/BetaFeature';
import CodingArenaView from '@/components/CodingArenaView';
import { renderMarkdown } from '@/lib/markdown';

const TERMINAL_SESSION_STATUSES = new Set(['none', 'expired', 'stopped', 'terminated']);
// Extension only opens near the end of a session; mirrors the backend rule.
const EXTEND_WINDOW_MINUTES = 20;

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
        // "Start" while the pod is already running.
        setTerminalVmId((prev) => prev ?? res.data.session_id);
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
      <div className="mb-6">
        <M3eButton variant="text" onClick={() => navigate('/challenges')}>
          Back to Challenges
        </M3eButton>
      </div>

      <div className={`${terminalVmId ? '-mx-6 lg:-mx-10 px-6 lg:px-6 grid grid-cols-1 lg:grid-cols-2 gap-4' : 'grid lg:grid-cols-12 gap-8'} relative`}>

        {/* Main Content Column */}
        <div className={`${terminalVmId ? 'h-[calc(100vh-6rem)] overflow-y-auto pr-2 scrollbar-thin' : 'lg:col-span-8'} space-y-8 transition-all duration-300`}>

          {/* Header Card */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className={`bg-[var(--m3e-surface)] rounded-2xl border ${isSolved ? 'border-emerald-200 shadow-emerald-50' : 'border-[var(--m3e-outline-variant)]/40'} shadow-sm overflow-hidden relative`}>


            {isSolved && (
              <div className="bg-emerald-50 border-b border-emerald-100 px-6 py-3 flex items-center gap-2">
                <div className="w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center">
                  <CheckCircle2 className="w-3 h-3 text-white" />
                </div>
                <span className="text-emerald-800 font-bold text-sm tracking-wide uppercase">Challenge Complete</span>
                <span className="text-emerald-600 font-mono font-bold ml-auto">+{pointsEarned} PTS</span>
              </div>
            )}

            <div className="p-8">
              <div className="flex justify-between items-start mb-4">
                <h1 className="text-3xl font-extrabold text-[var(--m3e-on-surface)] tracking-tight leading-tight">{challenge.title}</h1>
                <div className="flex items-center gap-2">
                  <M3eButton variant="text" onClick={handleShare}>
                    Share
                  </M3eButton>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--m3e-on-surface-variant)]">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor:
                          challenge.difficulty === 'easy' ? '#10b981' :
                          challenge.difficulty === 'medium' ? '#f59e0b' :
                          challenge.difficulty === 'hard' ? '#ef4444' : '#a1a1aa',
                      }}
                    />
                    {challenge.difficulty
                      ? challenge.difficulty[0].toUpperCase() + challenge.difficulty.slice(1)
                      : 'Unknown'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-6 text-sm text-[var(--m3e-on-surface-variant)] mb-6">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <span className="font-semibold text-[var(--m3e-on-surface)]">{getTotalPoints()} Points</span>
                </div>
                <div className="w-1 h-1 bg-[var(--app-surface-3)] rounded-full"></div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{challenge.solves} Solves</span>
                </div>
                {challenge.author && (
                  <>
                    <div className="w-1 h-1 bg-[var(--app-surface-3)] rounded-full"></div>
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--m3e-on-surface-variant)]">by</span>
                      <span className="font-medium text-[var(--m3e-on-surface)]">{challenge.author}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="prose prose-sm max-w-none">
                <div className="bg-[var(--app-surface-1)] rounded-xl p-6 border border-[var(--m3e-outline-variant)]/30">
                  <div
                    className="markdown-body font-sans text-base leading-relaxed text-[var(--m3e-on-surface-variant)]"
                    dangerouslySetInnerHTML={renderMarkdown(challenge.description || '')}
                  />
                </div>
              </div>
            </div>
          </motion.div>

          {/* Lab Environment - Gray/Black Theme */}
          {(challenge.docker_image || challenge.has_docker || challenge.is_multi_container) && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="bg-[var(--m3e-surface)] rounded-2xl shadow-lg overflow-hidden border border-[var(--m3e-outline-variant)]/40">
              <div className="bg-gradient-to-r from-[var(--app-surface-2)] to-[var(--app-surface-1)] border-b border-[var(--m3e-outline-variant)]/40 px-6 py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-gradient-to-br from-gray-700 to-gray-900 rounded-xl flex items-center justify-center shadow-md">
                    <Terminal className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="font-bold text-[var(--m3e-on-surface)]">Challenge Lab</h3>
                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Interactive environment</p>
                  </div>
                </div>
                {dockerInstance && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">{getDockerStatusLabel()}</span>
                    <div className="w-2 h-2 rounded-full bg-gray-600 animate-pulse"></div>
                  </div>
                )}
              </div>

              <div className="p-6">
                {!dockerInstance && dockerStatus !== 'none' && (
                  <M3eCallout variant="secondary" className="mb-4">
                    <Icon slot="icon" name="info" />
                    Lab status: <span className="font-semibold">{getDockerStatusLabel()}</span>
                  </M3eCallout>
                )}
                {startingDocker && (
                  <M3eCallout variant="secondary" className="mb-4">
                    <Icon slot="icon" name="hourglass_top" />
                    Lab status: <span className="font-semibold">Pending</span>
                  </M3eCallout>
                )}
                {!dockerInstance ? (
                  <div className="space-y-4">
                    <p className="text-[var(--m3e-on-surface-variant)] text-sm">
                      {startingDocker
                        ? "Preparing your lab environment. It'd take a minute for the machine IP..."
                        : 'Start a private lab instance to access the challenge environment.'}
                    </p>
                    <p className="text-[var(--m3e-on-surface-variant)] text-[11px] leading-relaxed italic mt-1">
                      Note: This instance can only be accessed through our VPN. 
                      Download configuration <a href="/access" className="underline font-bold hover:text-[var(--m3e-on-surface)] transition-colors">here</a>.
                    </p>
                    <Button
                      onClick={handleStartDocker}
                      disabled={startingDocker}
                      className="w-full sm:w-auto"
                    >
                      {startingDocker ? 'Initializing...' : 'Start Instance'}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-[var(--app-surface-1)] rounded-lg border border-[var(--m3e-outline-variant)]/40 p-4">
                      <div className="flex items-center justify-between gap-4">
                        <div className="grid grid-cols-2 gap-4 flex-1 min-w-0">
                        <div>
                          <p className="text-[var(--m3e-on-surface-variant)] text-xs uppercase mb-1">Target IP</p>
                          <div className="flex items-center gap-2">
                            {dockerInstance.target_ip ? (
                              <>
                                <p
                                  className="text-[var(--m3e-on-surface)] select-all cursor-pointer hover:text-[var(--m3e-on-surface-variant)] transition-colors text-lg font-bold font-mono"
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
                                  Copy
                                </M3eButton>
                              </>
                            ) : (
                              <div className="flex items-center gap-2" style={{ color: 'var(--warning)' }}>
                                <M3eLoadingIndicator style={{ '--m3e-loading-indicator-active-indicator-size': '16px' } as React.CSSProperties} />
                                <span className="text-sm font-medium">Pending...</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div>
                          <p className="text-[var(--m3e-on-surface-variant)] text-xs uppercase mb-1">Expires At</p>
                          <div className="flex items-baseline gap-2">
                            <p className={`text-lg font-bold font-mono ${remainingTime.mins < 20 ? 'text-amber-600' : 'text-[var(--m3e-on-surface)]'}`}>
                              {dockerInstance.expires_at ? new Date(dockerInstance.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'N/A'}
                            </p>
                            <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                              ({remainingTime.mins}m {remainingTime.secs}s)
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="relative w-16 h-16 shrink-0">
                        <M3eCircularProgressIndicator
                          value={ttlElapsedPct}
                          max={100}
                          variant={ttlElapsedPct >= 15 ? 'wavy' : 'flat'}
                          style={{ width: '64px', height: '64px' } as React.CSSProperties}
                        />
                        <span className="absolute inset-0 grid place-items-center text-[10px] font-bold font-mono" style={{ color: 'var(--text-primary)' }}>
                          {Math.round(ttlElapsedPct)}%
                        </span>
                      </div>
                    </div>
                  </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <M3eButton
                        variant="outlined"
                        onClick={handleStopDocker}
                        disabled={stoppingDocker}
                      >
                        {stoppingDocker ? (
                          <M3eLoadingIndicator style={{ '--m3e-loading-indicator-active-indicator-size': '16px' } as React.CSSProperties} />
                        ) : (
                          <Icon name="stop_circle" slot="icon" className="text-[16px]" />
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
                          <M3eLoadingIndicator style={{ '--m3e-loading-indicator-active-indicator-size': '16px' } as React.CSSProperties} />
                        ) : (
                          <Icon name="schedule" slot="icon" className="text-[16px]" />
                        )}
                        Extend +30m
                      </M3eButton>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* Challenge Artifacts Section */}
          {artifacts && artifacts.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-8 bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-lg overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] px-8 py-5">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-[var(--m3e-secondary-container)] p-2">
                    <Paperclip className="w-5 h-5 text-[var(--m3e-on-secondary-container)]" />
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--m3e-on-surface)]">Challenge artifacts</h2>
                </div>
                <span className="rounded-md border border-[var(--m3e-outline-variant)] px-2 py-0.5 font-mono text-[11px] text-[var(--m3e-on-surface-variant)]">
                  {artifacts.length} {artifacts.length === 1 ? 'file' : 'files'}
                </span>
              </div>
              <div className="bg-[var(--m3e-surface)] p-8">
                <p className="mb-6 text-sm font-medium text-[var(--m3e-on-surface-variant)]">
                  The following files are provided for this challenge. Download them to analyze and find the flag.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {artifacts.map((art) => (
                    <div
                      key={art.id}
                      className="group flex items-center justify-between p-4 bg-[var(--app-surface-1)] hover:bg-[var(--m3e-surface)] hover:shadow-md hover:border-indigo-200 border border-[var(--m3e-outline-variant)]/30 rounded-xl transition-all duration-200 cursor-default"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-[var(--m3e-surface)] rounded-lg flex items-center justify-center border border-[var(--m3e-outline-variant)]/40 group-hover:bg-indigo-50 group-hover:border-indigo-100 transition-colors">
                          <FileText className="w-6 h-6 text-[var(--m3e-on-surface-variant)] group-hover:text-indigo-600" />
                        </div>
                        <div>
                          <p className="font-bold text-[var(--m3e-on-surface)] group-hover:text-indigo-700 transition-colors">{art.filename}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] bg-[var(--app-surface-3)] text-[var(--m3e-on-surface-variant)] px-1.5 py-0.5 rounded font-mono uppercase">
                              {(art.file_size / 1024).toFixed(1)} KB
                            </span>
                            <span className="text-[11px] text-[var(--m3e-on-surface-variant)] font-medium">
                              {art.mime_type?.split('/')[1]?.toUpperCase() || 'DATA'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <a
                        href={`${API}/artifacts/download/${art.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-3 text-[var(--m3e-on-surface-variant)] hover:text-indigo-600 hover:bg-[var(--m3e-surface)] rounded-full transition-all flex items-center justify-center border border-transparent hover:border-indigo-100 hover:shadow-sm"
                        title="Download Artifact"
                      >
                        <Download className="w-5 h-5" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* Questions Section */}
          {challenge.questions && challenge.questions.length > 0 && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 px-2">
                <HelpCircle className="w-5 h-5 text-[var(--m3e-on-surface)]" />
                <h2 className="text-lg font-bold text-[var(--m3e-on-surface)] uppercase tracking-wide">Tasks</h2>
              </div>

              <div className="space-y-4">
                {challenge.questions.map((question, idx) => {
                  const isQuestionSolved = solvedQuestions.includes(idx);
                  return (
                    <Card key={idx} className={`border transition-all ${isQuestionSolved ? 'border-emerald-200 bg-emerald-50/20' : 'border-[var(--m3e-outline-variant)]/40'}`}>
                      <CardContent className="p-6">
                        <div className="flex items-start gap-4 mb-4">
                          <div className={`w-8 h-8 rounded-lg flex-shrink-0 flex items-center justify-center font-bold text-sm ${isQuestionSolved ? 'bg-emerald-100 text-emerald-700' : 'bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)]'}`}>
                            {isQuestionSolved ? <CheckCircle2 className="w-5 h-5" /> : idx + 1}
                          </div>
                          <div className="flex-1 pt-1">
                            <p className={`font-semibold ${isQuestionSolved ? 'text-emerald-800' : 'text-[var(--m3e-on-surface)]'}`}>{question.question}</p>
                            <p className="text-xs font-mono text-[var(--m3e-on-surface-variant)] mt-1">{question.points} PTS</p>
                          </div>
                        </div>

                        {!isQuestionSolved && (
                          <div className="flex gap-3 pl-12">
                            <M3eFormField variant="outlined" className="flex-1">
                              <input
                                placeholder="Answer..."
                                value={questionInputs[idx] || ''}
                                onChange={(e) => setQuestionInputs(prev => ({ ...prev, [idx]: e.target.value }))}
                                className="w-full bg-transparent px-3 py-3 text-sm outline-none"
                              />
                            </M3eFormField>
                            <M3eButton
                              onClick={() => handleSubmitQuestion(idx)}
                              disabled={submittingQuestion === idx || !questionInputs[idx]?.trim()}
                            >
                              {submittingQuestion === idx ? <InlineLoading /> : 'Submit'}
                            </M3eButton>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main Flag Submission */}
          {(challenge.has_main_flag !== false) && (
            <div className="mt-8">
              <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-lg overflow-hidden">
                <div className="bg-[var(--app-surface-1)]/50 px-8 py-4 border-b border-[var(--m3e-outline-variant)]/30 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Flag className="w-5 h-5 text-[var(--m3e-on-surface)]" />
                    <h2 className="text-lg font-bold text-[var(--m3e-on-surface)] uppercase tracking-wide">Final Flag</h2>
                  </div>
                </div>
                <div className="p-8">
                  <form onSubmit={handleSubmitFlag} className="flex flex-col sm:flex-row gap-3 items-stretch">
                    <M3eFormField variant="outlined" className="flex-1">
                      <input
                        placeholder="CTF{...}"
                        value={flagInput}
                        onChange={(e) => setFlagInput(e.target.value)}
                        disabled={isSolved || submitting}
                        className="w-full bg-transparent px-4 py-4 font-mono text-lg outline-none disabled:opacity-60"
                        data-testid="flag-input"
                      />
                    </M3eFormField>
                    <M3eButton
                      onClick={(e) => { e.preventDefault(); handleSubmitFlag(e); }}
                      disabled={isSolved || submitting || !flagInput.trim()}
                      data-testid="submit-flag-button"
                    >
                      {submitting ? (
                        <InlineLoading />
                      ) : 'Submit Flag'}
                    </M3eButton>
                    {submitResult === 'correct' && (
                      <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-emerald-600 font-bold mt-3 pl-4 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4" /> Flag Accepted! Well done.
                      </motion.p>
                    )}
                    {submitResult === 'incorrect' && (
                      <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-red-500 font-bold mt-3 pl-4 flex items-center gap-2">
                        <X className="w-4 h-4" /> Incorrect Flag. Try again.
                      </motion.p>
                    )}
                  </form>
                </div>
              </div>
            </div>
          )}

        </div>


        {/* Terminal Column */}
        {terminalVmId && (
          <div className="h-[calc(100vh-6rem)] sticky top-20 flex flex-col gap-2">
            {attackboxSession?.expires_at && (
              <div className={`rounded-lg border px-3 py-1.5 text-xs ${
                attackboxRemaining.mins < 5
                  ? 'border-red-300 bg-red-50 text-red-700'
                  : 'border-zinc-200 bg-[var(--m3e-surface)] text-[var(--m3e-on-surface-variant)]'
              }`}>
                <div className="flex items-center justify-between">
                <span className="font-medium">
                  AttackBox · {attackboxRemaining.mins}m {String(attackboxRemaining.secs).padStart(2, '0')}s left
                </span>
                {attackboxRemaining.mins < EXTEND_WINDOW_MINUTES ? (
                  <M3eButton variant="text" onClick={handleExtendAttackbox}>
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
                  style={{ '--m3e-linear-progress-indicator-thickness': '4px', marginTop: '6px' } as React.CSSProperties}
                />
              </div>
            )}
            <div className="flex-1 min-h-0">
              <TerminalComponent
                vmId={terminalVmId}
                onClose={handleDetachTerminal}
              />
            </div>
          </div>
        )}

        {/* Sidebar Column - Hide when terminal is open to make space */}
        {!terminalVmId && (
          <div className="lg:col-span-4 space-y-8">

            {/* Browser AttackBox Launch Card - hidden when the challenge opts out */}
            {challenge.allow_attackbox !== false && (
            <div className="bg-zinc-900 rounded-2xl border border-zinc-800 shadow-xl overflow-hidden relative group">
              <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/10 to-purple-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

              <div className="p-6 relative">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 bg-zinc-800 rounded-lg flex items-center justify-center border border-zinc-700 shadow-inner">
                    <Terminal className="w-5 h-5 text-emerald-400" />
                  </div>
                  <Badge variant="outline" className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20 uppercase text-[10px] tracking-wider font-bold">
                    AttackBox
                  </Badge>
                </div>

                <h3 className="text-white font-bold text-lg mb-2">Internal Terminal</h3>
                <p className="text-[var(--m3e-on-surface-variant)] text-sm mb-6 leading-relaxed">
                  Launch a pro-grade Kali Linux environment directly in your browser. No VPN required.
                </p>

                {attackboxSession?.session_id ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Running
                      </span>
                      {attackboxSession.expires_at ? (
                        <span className="font-mono text-zinc-300">
                          {attackboxRemaining.mins}m {String(attackboxRemaining.secs).padStart(2, '0')}s left
                        </span>
                      ) : (
                        <span className="font-mono text-[var(--m3e-on-surface-variant)]">TTL from the engine</span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        onClick={handleOpenTerminalModal}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold border-0"
                      >
                        <Terminal className="w-4 h-4 mr-2" />
                        {terminalVmId ? 'Terminal Open' : 'Reconnect'}
                      </Button>
                      {attackboxRemaining.mins < EXTEND_WINDOW_MINUTES && (
                        <Button
                          onClick={handleExtendAttackbox}
                          variant="outline"
                          className="bg-transparent border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-300"
                        >
                          +30m
                        </Button>
                      )}
                      <Button
                        onClick={handleStopAttackbox}
                        variant="outline"
                        className="bg-transparent border-red-500/40 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                      >
                        Stop
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    onClick={handleOpenTerminalModal}
                    className="w-full"
                  >
                    Launch Terminal
                  </Button>
                )}
              </div>
            </div>
            )}

            {/* Intel / Hints Card */}
            <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-sm overflow-hidden sticky top-24">
              <div className="bg-[var(--app-surface-1)]/50 px-6 py-4 border-b border-[var(--m3e-outline-variant)]/30">
                <div className="flex items-center gap-2">
                  <Lightbulb className="w-5 h-5 text-amber-500" />
                  <h2 className="text-sm font-bold text-[var(--m3e-on-surface)] uppercase tracking-wide">Hints</h2>
                </div>
              </div>

              <div className="p-0">
                {challenge.hints && challenge.hints.length > 0 ? (
                  <div className="divide-y divide-gray-100">
                    {challenge.hints.map((hint, index) => {
                      const isVisible = visibleHints.includes(index);
                      return (
                        <div key={index} className="p-4">
                          <div
                            className="flex items-center justify-between cursor-pointer group"
                            onClick={() => {
                              if (isVisible) {
                                setVisibleHints(prev => prev.filter(i => i !== index));
                              } else {
                                setVisibleHints(prev => [...prev, index]);
                              }
                            }}
                          >
                            <span className="font-bold text-sm text-[var(--m3e-on-surface)]">Hint #{index + 1}</span>
                            <M3eIconButton
                              variant="standard"
                              aria-label={isVisible ? 'Hide hint' : 'Show hint'}
                            >
                              {isVisible ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </M3eIconButton>
                          </div>

                          {isVisible && (
                            <div className="mt-3 bg-amber-50/50 p-3 rounded-lg border border-amber-100 text-sm text-[var(--m3e-on-surface)] animate-in fade-in slide-in-from-top-1 duration-200">
                              {hint.text}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-8 text-center">
                    <p className="text-[var(--m3e-on-surface-variant)] text-sm italic">No hints available for this challenge.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Challenge IP for Docker challenges */}
            {(challenge.docker_image || challenge.has_docker || challenge.is_multi_container) && dockerInstance && (
              <div className="bg-[var(--m3e-surface)] rounded-2xl border border-[var(--m3e-outline-variant)]/40 shadow-sm p-6">
                <h3 className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-widest mb-4">Challenge IP</h3>
                <div
                  className="bg-[var(--app-surface-1)] rounded-lg p-4 cursor-pointer hover:bg-[var(--app-surface-2)] transition-colors border border-[var(--m3e-outline-variant)]/40"
                  onClick={() => {
                    navigator.clipboard.writeText(dockerInstance.target_ip);
                    toast.success('IP copied!');
                  }}
                >
                  <p className="text-[var(--m3e-on-surface)] font-mono text-xl font-bold text-center">{dockerInstance.target_ip}</p>
                  <p className="text-[var(--m3e-on-surface-variant)] text-xs text-center mt-2">Click to copy</p>
                </div>
                <div className="mt-4 flex items-center justify-between text-sm">
                  <span className="text-[var(--m3e-on-surface-variant)]">Time left:</span>
                  <span className={`font-mono font-medium ${remainingTime.mins < 20 ? 'text-amber-600' : 'text-[var(--m3e-on-surface)]'}`}>
                    {remainingTime.mins}m {remainingTime.secs}s
                  </span>
                </div>
              </div>
            )}

            {/* Tags Card */}
            <div className="rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] p-6">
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
        style={{ '--m3e-dialog-min-width': 'min(480px, 92vw)', '--m3e-dialog-max-width': 'min(480px, 92vw)' } as React.CSSProperties}
      >
        <span slot="header" className="text-xl font-bold">Start Terminal Environment</span>
        <p className="text-sm -mt-2 mb-4" style={{ color: 'var(--text-muted)' }}>Select an operating system to launch.</p>

        <div className="flex items-center gap-3 p-4 rounded-xl" style={{ backgroundColor: 'var(--bg-tertiary)', border: '1px solid var(--border-light)' }}>
          <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--accent-subtle)', color: 'var(--accent)' }}>
            <Icon name="terminal" className="text-[20px]" />
          </div>
          <div>
            <p className="font-bold" style={{ color: 'var(--text-primary)' }}>Browser Attackbox</p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>The platform spins up a Linux environment you reach through a browser terminal.</p>
          </div>
        </div>

        <div className="mt-4 rounded-xl p-3 flex gap-3 text-sm" style={{ backgroundColor: 'var(--warning-light)', color: 'var(--warning)' }}>
          <Icon name="lightbulb" className="text-[20px] shrink-0" />
          <p>Challenge files are mounted at <code className="font-mono">/artifacts</code> when the environment starts.</p>
        </div>

        <div slot="actions" className="flex justify-end gap-2">
          <M3eButton variant="text" onClick={() => setShowOsModal(false)}>Cancel</M3eButton>
          <M3eButton variant="filled" onClick={handleStartTerminal} disabled={startingTerminal}>
            {startingTerminal ? (
              <InlineLoading />
            ) : (
              <Icon name="play_arrow" slot="icon" className="text-[16px]" />
            )}
            Launch Environment
          </M3eButton>
        </div>
      </M3eDialog>

    </Layout>
  );
};

export default ChallengeDetail;
