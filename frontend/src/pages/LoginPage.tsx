import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import { API, toast } from '../App';
import { InlineLoading } from '@/components/Loading';
import { Button } from '@/components/M3eCompat';
import {
    ArrowLeft, Eye, EyeOff, Mail, Lock, User,
    ArrowRight, Globe, Github, AlertTriangle, Shield, X, Loader2
} from '@/components/MaterialIcons';
import ShapeBackdrop from '@/components/ShapeBackdrop';
import { FloatingElement } from '@/components/landing/FloatingElement';

const getErrorMessage = (error: any, defaultMsg: string): string => {
    if (error.response?.data?.detail) {
        const detail = error.response.data.detail;
        if (Array.isArray(detail)) {
            return detail.map((err: any) => {
                const field = err.loc ? err.loc.join('.') : '';
                return `${field ? field + ': ' : ''}${err.msg}`;
            }).join(', ');
        } else if (typeof detail === 'string') {
            return detail;
        } else if (detail.message) {
            return detail.message;
        }
    }
    return defaultMsg;
};

const LoginPage = ({ setUser }) => {
    const navigate = useNavigate();
    const [isLogin, setIsLogin] = useState(true);
    const [showForgotPassword, setShowForgotPassword] = useState(false);

    // Form mechanics
    const [formData, setFormData] = useState({ username: '', email: '', password: '' });
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    // Session conflict state
    const [sessionConflict, setSessionConflict] = useState<{
        show: boolean;
        sessionInfo?: any;
        step: 'confirm' | 'otp';
    }>({ show: false, step: 'confirm' });
    const [otpCode, setOtpCode] = useState(['', '', '', '', '', '']);
    const [otpExpiry, setOtpExpiry] = useState(0);
    const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        setFormData({ username: '', email: '', password: '' });
        setShowForgotPassword(false);
    }, [isLogin]);

    // OTP countdown timer
    useEffect(() => {
        if (otpExpiry > 0) {
            const timer = setInterval(() => setOtpExpiry(prev => Math.max(0, prev - 1)), 1000);
            return () => clearInterval(timer);
        }
    }, [otpExpiry]);

    // Listen for OAuth callbacks (GitHub and Google)
    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            if (event.data?.type === 'github-login-success' || event.data?.type === 'google-login-success') {
                const { token, user, session_token } = event.data.data;
                localStorage.setItem('token', token);
                if (session_token) localStorage.setItem('session_token', session_token);
                window.dispatchEvent(new Event('token-changed'));
                // Ensure username is set (OAuth might only return name)
                const userData = {
                    ...user,
                    username: user.username || user.name
                };
                localStorage.setItem('user', JSON.stringify(userData));
                setUser(userData);
                const provider = event.data.type === 'github-login-success' ? 'GitHub' : 'Google';
                toast.success(`Logged in with ${provider}!`);
                navigate('/dashboard');
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [setUser, navigate]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const endpoint = isLogin ? '/auth/login' : '/auth/register';
            const data = isLogin ? { email: formData.email, password: formData.password } : formData;
            const response = await axios.post(`${API}${endpoint}`, data);
            localStorage.setItem('token', response.data.token);
            if (response.data.session_token) {
                localStorage.setItem('session_token', response.data.session_token);
            }
            window.dispatchEvent(new Event('token-changed'));
            setUser(response.data.user);
            toast.success(isLogin ? "Welcome back." : "Account created.");
            navigate('/dashboard');
        } catch (error: any) {
            // Handle session conflict (409)
            if (error.response?.status === 409) {
                const detail = error.response?.data?.detail;
                if (detail?.code === 'SESSION_CONFLICT') {
                    setSessionConflict({
                        show: true,
                        sessionInfo: detail.session_info,
                        step: 'confirm'
                    });
                    return;
                }
            }
            toast.error(getErrorMessage(error, 'Authentication failed'));
        } finally {
            setLoading(false);
        }
    };

    const handleForceLogoutRequest = async () => {
        setLoading(true);
        try {
            const response = await axios.post(`${API}/auth/force-logout/request`, {
                email: formData.email,
                password: formData.password
            });
            toast.success('Verification code sent!');
            setSessionConflict(prev => ({ ...prev, step: 'otp' }));
            setOtpExpiry(response.data.expires_in || 300);
            setOtpCode(['', '', '', '', '', '']);
            // Focus first OTP input
            setTimeout(() => otpInputRefs.current[0]?.focus(), 100);
        } catch (error: any) {
            toast.error(getErrorMessage(error, 'Failed to send verification code'));
        } finally {
            setLoading(false);
        }
    };

    const handleOtpChange = (index: number, value: string) => {
        if (!/^\d*$/.test(value)) return; // Only digits

        const newOtp = [...otpCode];
        newOtp[index] = value.slice(-1); // Only last digit
        setOtpCode(newOtp);

        // Auto-focus next input
        if (value && index < 5) {
            otpInputRefs.current[index + 1]?.focus();
        }
    };

    const handleOtpKeyDown = (index: number, e: React.KeyboardEvent) => {
        if (e.key === 'Backspace' && !otpCode[index] && index > 0) {
            otpInputRefs.current[index - 1]?.focus();
        }
    };

    const handleOtpPaste = (e: React.ClipboardEvent) => {
        e.preventDefault();
        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        const newOtp = [...otpCode];
        pasted.split('').forEach((char, i) => {
            if (i < 6) newOtp[i] = char;
        });
        setOtpCode(newOtp);
        if (pasted.length === 6) {
            otpInputRefs.current[5]?.focus();
        }
    };

    const handleVerifyOtp = async () => {
        const code = otpCode.join('');
        if (code.length !== 6) {
            toast.error('Please enter the complete 6-digit code');
            return;
        }

        setLoading(true);
        try {
            const response = await axios.post(`${API}/auth/force-logout/verify`, {
                email: formData.email,
                password: formData.password,
                otp_code: code
            });

            localStorage.setItem('token', response.data.token);
            if (response.data.session_token) {
                localStorage.setItem('session_token', response.data.session_token);
            }
            window.dispatchEvent(new Event('token-changed'));
            setUser(response.data.user);
            toast.success('Logged in successfully!');
            setSessionConflict({ show: false, step: 'confirm' });
            navigate('/dashboard');
        } catch (error: any) {
            toast.error(getErrorMessage(error, 'Invalid verification code'));
        } finally {
            setLoading(false);
        }
    };

    const handleForgotPassword = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            await axios.post(`${API}/auth/password-reset/request`, {
                email: formData.email
            });
            toast.success('Reset instructions sent to your email!');
            setShowForgotPassword(false);
        } catch (error: any) {
            toast.error(getErrorMessage(error, 'Failed to send reset email'));
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        try {
            const res = await axios.get(`${API}/auth/google/login`);
            // Open popup for OAuth
            const width = 600;
            const height = 700;
            const left = window.screenX + (window.outerWidth - width) / 2;
            const top = window.screenY + (window.outerHeight - height) / 2;
            window.open(
                res.data.url,
                'google-login',
                `width=${width},height=${height},left=${left},top=${top}`
            );
        } catch (e) {
            toast.error('Failed to initiate Google login');
        }
    };

    const handleGithubLogin = async () => {
        try {
            const res = await axios.get(`${API}/auth/github/login`);
            // Open popup for OAuth
            const width = 600;
            const height = 700;
            const left = window.screenX + (window.outerWidth - width) / 2;
            const top = window.screenY + (window.outerHeight - height) / 2;
            window.open(
                res.data.url,
                'github-login',
                `width=${width},height=${height},left=${left},top=${top}`
            );
        } catch (e) {
            toast.error('Failed to initiate GitHub login');
        }
    };

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    return (
        <div className="min-h-screen bg-[var(--m3e-surface)] flex overflow-hidden relative selection:bg-[var(--m3e-inverse-surface)] selection:text-[var(--m3e-inverse-on-surface)]">
            <ShapeBackdrop />

            {/* === SESSION CONFLICT MODAL === */}
            <AnimatePresence>
                {sessionConflict.show && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
                        onClick={() => setSessionConflict({ show: false, step: 'confirm' })}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-[var(--m3e-surface)] rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
                        >
                            {/* Header */}
                            <div className="bg-gradient-to-r from-[var(--m3e-on-surface)]/0.05 to-[var(--m3e-on-surface)]/0.1 border-b border-[var(--m3e-outline-variant)]/50 px-6 py-5">
                                <div className="flex items-start gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-[var(--m3e-inverse-surface)] flex items-center justify-center flex-shrink-0">
                                        <Shield className="w-6 h-6 text-[var(--m3e-inverse-on-surface)]" />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-bold text-[var(--m3e-on-surface)]">Active Session Detected</h3>
                                        <p className="text-sm text-[var(--m3e-on-surface-variant)] mt-0.5">This account is already logged in elsewhere</p>
                                    </div>
                                    <button
                                        onClick={() => setSessionConflict({ show: false, step: 'confirm' })}
                                        className="ml-auto p-1.5 hover:bg-[var(--app-surface-2)] rounded-lg transition-colors"
                                    >
                                        <X className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                    </button>
                                </div>
                            </div>

                            {/* Content */}
                            <div className="p-6">
                                {sessionConflict.step === 'confirm' ? (
                                    <>
                                        <div className="bg-[var(--app-surface-1)] rounded-xl p-4 mb-6">
                                            <div className="flex items-center gap-3 text-sm text-[var(--m3e-on-surface-variant)] mb-2">
                                                <Shield className="w-4 h-4 text-[var(--m3e-on-surface-variant)]" />
                                                <span>Current active session:</span>
                                            </div>
                                            <div className="space-y-1.5 text-sm">
                                                <div className="flex justify-between">
                                                    <span className="text-[var(--m3e-on-surface-variant)]">IP Address:</span>
                                                    <span className="font-mono text-[var(--m3e-on-surface)]">{sessionConflict.sessionInfo?.ip_address || 'Unknown'}</span>
                                                </div>
                                                {sessionConflict.sessionInfo?.created_at && (
                                                    <div className="flex justify-between">
                                                        <span className="text-[var(--m3e-on-surface-variant)]">Logged in:</span>
                                                        <span className="text-[var(--m3e-on-surface)]">
                                                            {new Date(sessionConflict.sessionInfo.created_at).toLocaleString()}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <p className="text-sm text-[var(--m3e-on-surface-variant)] mb-6">
                                            To prevent data conflicts, only one session is allowed at a time.
                                            We'll send a verification code to your email to confirm it's you.
                                        </p>

                                        <div className="flex gap-3">
                                            <Button
                                                variant="outline"
                                                onClick={() => setSessionConflict({ show: false, step: 'confirm' })}
                                                className="flex-1"
                                            >
                                                Cancel
                                            </Button>
                                            <Button
                                                onClick={handleForceLogoutRequest}
                                                disabled={loading}
                                                className="flex-1 bg-[var(--m3e-inverse-surface)] hover:bg-[var(--m3e-inverse-surface)]/90 text-[var(--m3e-inverse-on-surface)]"
                                            >
                                                {loading ? <InlineLoading /> : 'Force Logout & Login'}
                                            </Button>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="text-center mb-6">
                                            <div className="w-16 h-16 rounded-full bg-[var(--app-surface-2)] flex items-center justify-center mx-auto mb-4">
                                                <Mail className="w-8 h-8 text-[var(--m3e-on-surface)]" />
                                            </div>
                                            <h4 className="text-lg font-semibold text-[var(--m3e-on-surface)]">Check your email</h4>
                                            <p className="text-sm text-[var(--m3e-on-surface-variant)] mt-1">
                                                We sent a 6-digit code to {formData.email?.slice(0, 3)}***@{formData.email?.split('@')[1]}
                                            </p>
                                        </div>

                                        {/* OTP Input */}
                                        <div className="flex justify-center gap-2 mb-4" onPaste={handleOtpPaste}>
                                            {otpCode.map((digit, index) => (
                                                <input
                                                    key={index}
                                                    ref={(el) => otpInputRefs.current[index] = el}
                                                    type="text"
                                                    inputMode="numeric"
                                                    maxLength={1}
                                                    value={digit}
                                                    onChange={(e) => handleOtpChange(index, e.target.value)}
                                                    onKeyDown={(e) => handleOtpKeyDown(index, e)}
                                                    className="w-12 h-14 text-center text-xl font-bold border-2 border-[var(--m3e-outline-variant)]/40 rounded-xl focus:border-[var(--m3e-on-surface)]/0.9 focus:ring-2 focus:ring-[var(--m3e-primary)]/20 outline-none transition-all"
                                                />
                                            ))}
                                        </div>

                                        {/* Timer */}
                                        {otpExpiry > 0 && (
                                            <p className="text-center text-sm text-[var(--m3e-on-surface-variant)] mb-6">
                                                Code expires in <span className="font-mono font-medium text-[var(--m3e-on-surface)]">{formatTime(otpExpiry)}</span>
                                            </p>
                                        )}

                                        <Button
                                            onClick={handleVerifyOtp}
                                            disabled={loading || otpCode.join('').length !== 6}
                                            className="w-full bg-[var(--m3e-inverse-surface)] hover:bg-[var(--m3e-inverse-surface)]/90 text-[var(--m3e-inverse-on-surface)] h-11"
                                        >
                                            {loading ? <InlineLoading /> : 'Verify & Login'}
                                        </Button>

                                        <button
                                            onClick={() => setSessionConflict(prev => ({ ...prev, step: 'confirm' }))}
                                            className="w-full mt-3 text-sm text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
                                        >
                                            ← Go back
                                        </button>
                                    </>
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* === LEFT SIDE: HERO-STYLE CREATIVE === */}
            <div className="hidden lg:flex w-1/2 relative bg-[var(--app-surface-1)]/50 overflow-hidden items-center justify-center p-16 border-r border-[var(--m3e-outline-variant)]/30">
                {/* Background Grid & Noise (Matches Landing Page) */}
                <div className="absolute inset-0 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:14px_24px]"></div>
                <div className="absolute inset-0 bg-noise opacity-40 pointer-events-none mix-blend-overlay"></div>

                <div className="relative z-10 w-full max-w-xl">
                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 shadow-sm hover:shadow-md text-[var(--m3e-on-surface-variant)] rounded-full mb-12 transition-all hover:pr-6 group"
                    >
                        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                        <span className="text-sm font-semibold">Back to Home</span>
                    </Link>

                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.8 }}
                    >
                        <h1 className="text-6xl font-black text-[var(--m3e-on-surface)]/0.95 mb-6 leading-none tracking-tight">
                            SECURE <br />
                            <span className="text-transparent bg-clip-text bg-gradient-to-r from-[var(--m3e-on-surface)]/0.4 to-[var(--m3e-on-surface)]/0.6">
                                ACCESS
                            </span>
                        </h1>
                        <p className="text-lg text-[var(--m3e-on-surface-variant)] leading-relaxed max-w-md font-medium">
                            Enter the RLabZ ecosystem. Advanced CTF simulations await.
                        </p>
                    </motion.div>

                    {/* Floating Vinyl Stickers (Reused from Hero) */}
                    <div className="relative h-64 w-full perspective-1000 mt-10">
                        {/* Sticker 1: Terminal */}
                        <FloatingElement depth={1} floatDuration={6} initialX={-40} initialY={0} className="absolute left-0 top-0">
                            <div className="relative group transform -rotate-3 hover:rotate-0 transition-transform duration-300">
                                <div className="absolute -inset-[3px] bg-[var(--m3e-surface)] rounded-xl shadow-[0_8px_16px_rgba(0,0,0,0.15)]"></div>
                                <div className="relative w-64 bg-[#0f0f0f] rounded-lg shadow-sm overflow-hidden border border-[var(--m3e-on-surface)]/5">
                                    <div className="flex px-4 py-3 bg-[#1a1a1a] items-center gap-2 border-b border-[var(--m3e-inverse-on-surface)]/50">
                                        <div className="w-2.5 h-2.5 rounded-full bg-red-500"></div>
                                        <div className="w-2.5 h-2.5 rounded-full bg-yellow-500"></div>
                                        <div className="w-2.5 h-2.5 rounded-full bg-green-500"></div>
                                    </div>
                                    <div className="p-4 font-mono text-[10px] text-[var(--m3e-on-surface-variant)] space-y-2">
                                        <div className="flex gap-2">
                                            <span className="text-green-400">➜</span>
                                            <span className="text-blue-400">~</span>
                                            <span>./auth_sequence.sh</span>
                                        </div>
                                        <div className="text-[var(--m3e-on-surface-variant)]">Initializing handshake...</div>
                                        <div className="text-green-500">Connection established.</div>
                                    </div>
                                </div>
                            </div>
                        </FloatingElement>

                        {/* Sticker 2: High Voltage */}
                        <FloatingElement depth={2} floatDuration={8} initialX={140} initialY={-60} className="absolute right-10 -top-10">
                            <div className="relative group transform rotate-12 hover:rotate-6 transition-transform duration-300">
                                <div className="absolute -inset-[3px] bg-[var(--m3e-surface)] rounded-lg shadow-[0_8px_16px_rgba(0,0,0,0.15)]"></div>
                                <div className="relative w-28 h-24 bg-yellow-400 rounded-md flex flex-col items-center justify-center p-2 border-4 border-[var(--m3e-on-surface)]/0.9 shadow-sm overflow-hidden">
                                    <div className="text-[var(--m3e-on-surface)] font-black text-2xl mb-1">⚠</div>
                                    <div className="text-[var(--m3e-on-surface)] text-[9px] font-bold uppercase tracking-tighter leading-3 text-center border-t-2 border-[var(--m3e-on-surface)]/0.9 pt-1 w-full">
                                        RESTRICTED<br />AREA
                                    </div>
                                </div>
                            </div>
                        </FloatingElement>

                        {/* Sticker 3: Chip */}
                        <FloatingElement depth={0.5} floatDuration={5} initialX={80} initialY={80} className="absolute right-20 bottom-0">
                            <div className="relative group transform -rotate-12 hover:rotate-0 transition-transform duration-300">
                                <div className="absolute -inset-[3px] bg-[var(--m3e-surface)] rounded-md shadow-[0_8px_16px_rgba(0,0,0,0.15)]"></div>
                                <div className="relative w-20 h-20 bg-[var(--m3e-inverse-surface)] rounded-md flex items-center justify-center border border-[var(--m3e-on-surface)]/0.8">
                                    <div className="grid grid-cols-2 gap-1 opacity-50">
                                        <div className="w-2 h-2 bg-[var(--m3e-on-surface)]/0.6 rounded-full"></div>
                                        <div className="w-2 h-2 bg-[var(--m3e-on-surface)]/0.6 rounded-full"></div>
                                        <div className="w-2 h-2 bg-[var(--m3e-on-surface)]/0.6 rounded-full"></div>
                                        <div className="w-2 h-2 bg-[var(--m3e-on-surface)]/0.6 rounded-full"></div>
                                    </div>
                                </div>
                            </div>
                        </FloatingElement>
                    </div>
                </div>
            </div>

            {/* === RIGHT SIDE: CLEAN FORM === */}
            <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 bg-[var(--m3e-surface)] relative">
                <div className="w-full max-w-[400px]">
                    {/* Mobile Header */}
                    <div className="lg:hidden mb-10">
                        <Link to="/" className="inline-flex items-center gap-2 text-[var(--m3e-on-surface-variant)] mb-6 font-medium text-sm">
                            <ArrowLeft className="w-4 h-4" /> Back
                        </Link>
                        <div className="flex items-center gap-3">
                            <img src="/logo.png" alt="RLabZ" className="w-8 h-8" />
                            <span className="text-xl font-bold tracking-tight text-[var(--m3e-on-surface)]">RLabZ</span>
                        </div>
                    </div>

                    <div className="mb-8">
                        <h2 className="text-2xl font-bold tracking-tight text-[var(--m3e-on-surface)] mb-2">
                            {showForgotPassword ? 'Reset Password' : (isLogin ? 'Sign In' : 'Create Account')}
                        </h2>
                        <p className="text-[var(--m3e-on-surface-variant)] text-sm">
                            {showForgotPassword
                                ? 'Enter your email to receive instructions.'
                                : (isLogin ? 'Enter your credentials to continue.' : 'Join the platform to start hacking.')}
                        </p>
                    </div>

                    {!showForgotPassword && (
                        <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--app-surface-2)]/50 rounded-xl mb-8 border border-[var(--m3e-outline-variant)]/30">
                            <button
                                onClick={() => setIsLogin(true)}
                                className={`py-2 text-sm font-semibold rounded-lg transition-all ${isLogin ? 'bg-[var(--m3e-surface)] text-[var(--m3e-on-surface)] shadow-sm' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'}`}
                            >
                                Sign In
                            </button>
                            <button
                                onClick={() => setIsLogin(false)}
                                className={`py-2 text-sm font-semibold rounded-lg transition-all ${!isLogin ? 'bg-[var(--m3e-surface)] text-[var(--m3e-on-surface)] shadow-sm' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'}`}
                            >
                                Sign Up
                            </button>
                        </div>
                    )}

                    <AnimatePresence mode="wait">
                        <motion.form
                            key={showForgotPassword ? 'forgot' : (isLogin ? 'login' : 'register')}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            transition={{ duration: 0.2 }}
                            onSubmit={showForgotPassword ? handleForgotPassword : handleSubmit}
                            className="m3e-form-fields space-y-5"
                        >
                            {/* Form Fields */}
                            {showForgotPassword ? (
                                <div className="space-y-4">
                                    <div className="space-y-2">
                                        <label className="text-sm font-medium text-[var(--m3e-on-surface)]">Email Address</label>
                                        <input
                                            placeholder="name@example.com"
                                            value={formData.email}
                                            onChange={e => setFormData({ ...formData, email: e.target.value })}
                                            required
                                            className="bg-[var(--m3e-surface)]"
                                        />
                                    </div>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)] bg-[var(--app-surface-1)] p-2.5 rounded-lg border border-[var(--m3e-outline-variant)]/30">
                                        🔒 For security, you'll see a success message whether or not an account exists with this email.
                                    </p>
                                    <div className="flex gap-3">
                                        <Button type="button" variant="outline" onClick={() => setShowForgotPassword(false)} className="flex-1">Cancel</Button>
                                        <Button type="submit" disabled={loading} className="flex-1 bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] hover:bg-[var(--m3e-inverse-on-surface)]/0.8">Send Link</Button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {!isLogin && (
                                        <div className="space-y-2">
                                            <label className="text-sm font-medium text-[var(--m3e-on-surface)]">Username</label>
                                            <input
                                                placeholder="Pick a username"
                                                value={formData.username}
                                                onChange={e => setFormData({ ...formData, username: e.target.value })}
                                                required
                                                className="bg-[var(--m3e-surface)]"
                                            />
                                        </div>
                                    )}
                                    <div className="space-y-2">
                                        <label className="text-sm font-medium text-[var(--m3e-on-surface)]">Email</label>
                                        <input
                                            type="email"
                                            placeholder="name@example.com"
                                            value={formData.email}
                                            onChange={e => setFormData({ ...formData, email: e.target.value })}
                                            required
                                            className="bg-[var(--m3e-surface)]"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex justify-between items-center">
                                            <label className="text-sm font-medium text-[var(--m3e-on-surface)]">Password</label>
                                            {isLogin && (
                                                <button type="button" onClick={() => setShowForgotPassword(true)} className="text-xs font-medium text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]">
                                                    Forgot?
                                                </button>
                                            )}
                                        </div>
                                        <div className="relative">
                                            <input
                                                type={showPassword ? "text" : "password"}
                                                value={formData.password}
                                                onChange={e => setFormData({ ...formData, password: e.target.value })}
                                                required
                                                className="bg-[var(--m3e-surface)] pr-10"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPassword(!showPassword)}
                                                className="absolute right-3 top-2.5 text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
                                            >
                                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>

                                    <Button
                                        type="submit"
                                        disabled={loading}
                                        className="w-full h-11 bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] hover:bg-[var(--m3e-inverse-on-surface)]/0.8 rounded-lg font-medium shadow-lg shadow-[var(--m3e-on-surface)]/5"
                                    >
                                        {loading ? <InlineLoading /> : (isLogin ? 'Sign In' : 'Create Account')}
                                    </Button>
                                </>
                            )}
                        </motion.form>
                    </AnimatePresence>

                    {!showForgotPassword && (
                        <div className="mt-8">
                            <div className="relative">
                                <div className="absolute inset-0 flex items-center">
                                    <div className="w-full border-t border-[var(--m3e-outline-variant)]/30"></div>
                                </div>
                                <div className="relative flex justify-center text-xs uppercase">
                                    <span className="bg-[var(--m3e-surface)] px-2 text-[var(--m3e-on-surface-variant)] font-medium">Continue with</span>
                                </div>
                            </div>
                            <div className="mt-6 grid grid-cols-2 gap-3">
                                <button onClick={handleGoogleLogin} className="flex items-center justify-center gap-2 h-10 bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 hover:border-[var(--m3e-outline-variant)]/60 rounded-lg transition-all shadow-sm">
                                    <img src="/google-logo.svg" alt="Google" className="w-4 h-4" />
                                    <span className="text-sm font-medium text-[var(--m3e-on-surface)]">Google</span>
                                </button>
                                <button onClick={handleGithubLogin} className="flex items-center justify-center gap-2 h-10 bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 hover:border-[var(--m3e-outline-variant)]/60 rounded-lg transition-all shadow-sm">
                                    <img src="/github-mark.svg" alt="GitHub" className="w-4 h-4" />
                                    <span className="text-sm font-medium text-[var(--m3e-on-surface)]">GitHub</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default LoginPage;
