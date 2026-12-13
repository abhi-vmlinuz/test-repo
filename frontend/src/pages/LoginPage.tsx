import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import { API, toast } from '../App';
import { InlineLoading } from '@/components/Loading';
import { M3eButton } from '@m3e/react/button';
import { M3eIconButton } from '@m3e/react/icon-button';
import { M3eFormField } from '@m3e/react/form-field';
import SymbolIcon from '@/components/Icon';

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

const FEATURES = [
    { icon: 'terminal', title: 'Isolated challenge labs', text: 'Every challenge runs in its own sandboxed instance.' },
    { icon: 'groups', title: 'Team-based scoring', text: 'Solve together, climb the board together.' },
    { icon: 'leaderboard', title: 'Live scoreboard', text: 'Scores update the moment a flag lands.' },
];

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

    const fieldInputClass = "w-full bg-transparent px-3 py-3.5 text-sm text-[var(--m3e-on-surface)] outline-none placeholder:text-[var(--m3e-on-surface-variant)]";
    // m3e-form-field does not stretch by default; match the width of the
    // segmented control and buttons above and below it.
    const fieldProps = {
        variant: 'outlined' as const,
        className: 'w-full',
        style: {
            '--m3e-form-field-width': '100%',
            '--m3e-outlined-form-field-container-shape': '16px',
        } as React.CSSProperties,
    };

    return (
        <div className="relative min-h-screen overflow-hidden bg-[#F4F7EA] selection:bg-[var(--m3e-primary)] selection:text-[var(--m3e-on-primary)]">
            {/* full-bleed colour fields */}
            <div className="pointer-events-none absolute -right-40 -top-48 h-[640px] w-[640px] rounded-full bg-[#C9F27A] opacity-70 blur-3xl" aria-hidden />
            <div className="pointer-events-none absolute -left-48 top-[28%] h-[560px] w-[560px] rounded-full bg-[#8FD3F4] opacity-60 blur-3xl" aria-hidden />
            <div className="pointer-events-none absolute -bottom-56 right-[6%] h-[600px] w-[600px] rounded-full bg-[#F6D365] opacity-60 blur-3xl" aria-hidden />

            {/* === SESSION CONFLICT MODAL === */}
            <AnimatePresence>
                {sessionConflict.show && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
                        onClick={() => setSessionConflict({ show: false, step: 'confirm' })}
                    >
                        <motion.div
                            initial={{ scale: 0.96, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.96, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-w-md overflow-hidden rounded-[28px] bg-[#F4F2F5] shadow-2xl"
                        >
                            <div className="flex items-start gap-4 px-6 pt-6">
                                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                                    <SymbolIcon name="shield_person" className="text-[22px]" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-lg font-bold text-[var(--m3e-on-surface)]">Active session detected</h3>
                                    <p className="mt-0.5 text-sm text-[var(--m3e-on-surface-variant)]">This account is already logged in elsewhere.</p>
                                </div>
                                <button
                                    onClick={() => setSessionConflict({ show: false, step: 'confirm' })}
                                    className="ml-auto rounded-full p-1.5 text-[var(--m3e-on-surface-variant)] transition-colors hover:bg-[var(--app-surface-2)]"
                                    aria-label="Close"
                                >
                                    <SymbolIcon name="close" className="text-[20px]" />
                                </button>
                            </div>

                            <div className="p-6">
                                {sessionConflict.step === 'confirm' ? (
                                    <>
                                        <div className="mb-6 rounded-2xl border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] p-4">
                                            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--m3e-on-surface-variant)]">
                                                <SymbolIcon name="devices" className="text-[16px]" />
                                                Current active session
                                            </div>
                                            <div className="space-y-1.5 text-sm">
                                                <div className="flex justify-between gap-4">
                                                    <span className="text-[var(--m3e-on-surface-variant)]">IP address</span>
                                                    <span className="font-mono text-[var(--m3e-on-surface)]">{sessionConflict.sessionInfo?.ip_address || 'Unknown'}</span>
                                                </div>
                                                {sessionConflict.sessionInfo?.created_at && (
                                                    <div className="flex justify-between gap-4">
                                                        <span className="text-[var(--m3e-on-surface-variant)]">Logged in</span>
                                                        <span className="text-[var(--m3e-on-surface)]">
                                                            {new Date(sessionConflict.sessionInfo.created_at).toLocaleString()}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <p className="mb-6 text-sm text-[var(--m3e-on-surface-variant)]">
                                            Only one session is allowed at a time. We'll email a verification code to confirm it's you.
                                        </p>

                                        <div className="flex gap-3">
                                            <M3eButton
                                                variant="outlined"
                                                onClick={() => setSessionConflict({ show: false, step: 'confirm' })}
                                                className="flex-1"
                                            >
                                                Cancel
                                            </M3eButton>
                                            <M3eButton
                                                variant="filled"
                                                onClick={handleForceLogoutRequest}
                                                disabled={loading}
                                                className="flex-1"
                                            >
                                                {loading ? <InlineLoading /> : 'Force logout'}
                                            </M3eButton>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="mb-6 text-center">
                                            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--app-surface-2)]">
                                                <SymbolIcon name="mark_email_unread" className="text-[26px] text-[var(--m3e-on-surface)]" />
                                            </div>
                                            <h4 className="text-lg font-semibold text-[var(--m3e-on-surface)]">Check your email</h4>
                                            <p className="mt-1 text-sm text-[var(--m3e-on-surface-variant)]">
                                                We sent a 6-digit code to {formData.email?.slice(0, 3)}***@{formData.email?.split('@')[1]}
                                            </p>
                                        </div>

                                        <div className="mb-4 flex justify-center gap-2" onPaste={handleOtpPaste}>
                                            {otpCode.map((digit, index) => (
                                                <input
                                                    key={index}
                                                    ref={(el) => { otpInputRefs.current[index] = el; }}
                                                    type="text"
                                                    inputMode="numeric"
                                                    maxLength={1}
                                                    value={digit}
                                                    onChange={(e) => handleOtpChange(index, e.target.value)}
                                                    onKeyDown={(e) => handleOtpKeyDown(index, e)}
                                                    className="h-14 w-12 rounded-xl border-2 border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] text-center text-xl font-bold text-[var(--m3e-on-surface)] outline-none transition-all focus:border-[var(--m3e-primary)] focus:ring-2 focus:ring-[var(--m3e-primary)]/20"
                                                />
                                            ))}
                                        </div>

                                        {otpExpiry > 0 && (
                                            <p className="mb-6 text-center text-sm text-[var(--m3e-on-surface-variant)]">
                                                Code expires in <span className="font-mono font-medium text-[var(--m3e-on-surface)]">{formatTime(otpExpiry)}</span>
                                            </p>
                                        )}

                                        <M3eButton
                                            variant="filled"
                                            onClick={handleVerifyOtp}
                                            disabled={loading || otpCode.join('').length !== 6}
                                            className="w-full"
                                        >
                                            {loading ? <InlineLoading /> : 'Verify & sign in'}
                                        </M3eButton>

                                        <button
                                            onClick={() => setSessionConflict(prev => ({ ...prev, step: 'confirm' }))}
                                            className="mt-3 w-full text-sm text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
                                        >
                                            Back
                                        </button>
                                    </>
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="mx-auto my-4 flex min-h-[calc(100vh-2rem)] w-[calc(100%-1.5rem)] max-w-[1120px] overflow-hidden rounded-[32px] bg-[var(--m3e-surface)] shadow-[0_30px_80px_-30px_rgba(28,27,31,0.45)] sm:my-6 sm:min-h-[calc(100vh-3rem)]">
                {/* === FORM COLUMN === */}
                <div className="relative flex w-full items-center justify-center px-5 py-10 sm:px-10 lg:order-2 lg:w-[52%]">
                    <div className="w-full max-w-[400px]">
                        {/* Mobile header */}
                        <div className="mb-10 flex items-center justify-between lg:hidden">
                            <Link to="/" className="flex items-center gap-2.5">
                                <img src="/logo.png" alt="RLabZ" className="h-8 w-8 rounded-lg" />
                                <span className="text-lg font-bold tracking-tight text-[var(--m3e-on-surface)]">RLabZ</span>
                            </Link>
                            <Link
                                to="/"
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--m3e-outline-variant)]/50 px-3 py-1.5 text-xs font-semibold text-[var(--m3e-on-surface-variant)]"
                            >
                                <SymbolIcon name="arrow_back" className="text-[14px]" />
                                Home
                            </Link>
                        </div>

                        <div className="mb-7">
                            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[var(--m3e-on-surface)]">
                                {showForgotPassword ? 'Reset password' : (isLogin ? 'Sign in' : 'Create account')}
                            </h1>
                            <p className="mt-1.5 text-sm text-[var(--m3e-on-surface-variant)]">
                                {showForgotPassword
                                    ? 'Enter your email and we will send reset instructions.'
                                    : (isLogin ? 'Welcome back. Enter your credentials to continue.' : 'Join the platform and start solving.')}
                            </p>
                        </div>

                        {!showForgotPassword && (
                            <div className="mb-7 grid grid-cols-2 gap-1 rounded-full bg-[var(--app-surface-2)] p-1">
                                <button
                                    onClick={() => setIsLogin(true)}
                                    className={`rounded-full py-2 text-sm font-semibold transition-all ${isLogin
                                        ? 'bg-[var(--m3e-surface)] text-[var(--m3e-on-surface)] shadow-sm'
                                        : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'}`}
                                >
                                    Sign in
                                </button>
                                <button
                                    onClick={() => setIsLogin(false)}
                                    className={`rounded-full py-2 text-sm font-semibold transition-all ${!isLogin
                                        ? 'bg-[var(--m3e-surface)] text-[var(--m3e-on-surface)] shadow-sm'
                                        : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'}`}
                                >
                                    Sign up
                                </button>
                            </div>
                        )}

                        <AnimatePresence mode="wait">
                            <motion.form
                                key={showForgotPassword ? 'forgot' : (isLogin ? 'login' : 'register')}
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -8 }}
                                transition={{ duration: 0.18 }}
                                onSubmit={showForgotPassword ? handleForgotPassword : handleSubmit}
                                className="space-y-4"
                            >
                                {showForgotPassword ? (
                                    <>
                                        <M3eFormField {...fieldProps}>
                                            <label slot="label" htmlFor="reset-email">Email</label>
                                            <SymbolIcon slot="prefix" name="mail" className="text-[18px] text-[var(--m3e-on-surface-variant)]" />
                                            <input
                                                id="reset-email"
                                                type="email"
                                                placeholder="name@example.com"
                                                value={formData.email}
                                                onChange={e => setFormData({ ...formData, email: e.target.value })}
                                                required
                                                className={fieldInputClass}
                                            />
                                        </M3eFormField>
                                        <p className="flex items-start gap-2 rounded-2xl bg-[var(--app-surface-1)] p-3 text-xs text-[var(--m3e-on-surface-variant)]">
                                            <SymbolIcon name="lock" className="mt-0.5 text-[14px]" />
                                            For security you'll see the same success message whether or not an account exists for that email.
                                        </p>
                                        <div className="flex gap-3 pt-1">
                                            <M3eButton type="button" variant="outlined" onClick={() => setShowForgotPassword(false)} className="flex-1">
                                                Cancel
                                            </M3eButton>
                                            <M3eButton type="submit" variant="filled" disabled={loading} className="flex-1">
                                                {loading ? <InlineLoading /> : 'Send link'}
                                            </M3eButton>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        {!isLogin && (
                                            <M3eFormField {...fieldProps}>
                                                <label slot="label" htmlFor="username">Username</label>
                                                <SymbolIcon slot="prefix" name="person" className="text-[18px] text-[var(--m3e-on-surface-variant)]" />
                                                <input
                                                    id="username"
                                                    placeholder="Pick a username"
                                                    value={formData.username}
                                                    onChange={e => setFormData({ ...formData, username: e.target.value })}
                                                    required
                                                    className={fieldInputClass}
                                                />
                                            </M3eFormField>
                                        )}

                                        <M3eFormField {...fieldProps}>
                                            <label slot="label" htmlFor="email">Email</label>
                                            <SymbolIcon slot="prefix" name="mail" className="text-[18px] text-[var(--m3e-on-surface-variant)]" />
                                            <input
                                                id="email"
                                                type="email"
                                                placeholder="name@example.com"
                                                value={formData.email}
                                                onChange={e => setFormData({ ...formData, email: e.target.value })}
                                                required
                                                className={fieldInputClass}
                                            />
                                        </M3eFormField>

                                        <div>
                                            <M3eFormField {...fieldProps}>
                                                <label slot="label" htmlFor="password">Password</label>
                                                <SymbolIcon slot="prefix" name="lock" className="text-[18px] text-[var(--m3e-on-surface-variant)]" />
                                                <input
                                                    id="password"
                                                    type={showPassword ? "text" : "password"}
                                                    value={formData.password}
                                                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                                                    required
                                                    className={fieldInputClass}
                                                />
                                                <M3eIconButton
                                                    slot="suffix"
                                                    variant="standard"
                                                    onClick={() => setShowPassword(!showPassword)}
                                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                                >
                                                    <SymbolIcon name={showPassword ? 'visibility_off' : 'visibility'} className="text-[18px]" />
                                                </M3eIconButton>
                                            </M3eFormField>
                                            {isLogin && (
                                                <div className="mt-0.5 flex justify-end">
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowForgotPassword(true)}
                                                        className="rounded-full px-2 py-1 text-xs font-semibold text-[var(--m3e-primary)] hover:underline"
                                                    >
                                                        Forgot password?
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        <M3eButton
                                            type="submit"
                                            variant="filled"
                                            disabled={loading}
                                            className="mt-1 w-full"
                                            style={{ '--m3e-button-container-height': '48px' } as React.CSSProperties}
                                        >
                                            {loading ? <InlineLoading /> : (isLogin ? 'Sign in' : 'Create account')}
                                        </M3eButton>
                                    </>
                                )}
                            </motion.form>
                        </AnimatePresence>

                        {!showForgotPassword && (
                            <div className="mt-8">
                                <div className="relative">
                                    <div className="absolute inset-0 flex items-center">
                                        <div className="w-full border-t border-[var(--m3e-outline-variant)]/40"></div>
                                    </div>
                                    <div className="relative flex justify-center">
                                        <span className="bg-[var(--m3e-surface)] px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">
                                            Continue with
                                        </span>
                                    </div>
                                </div>
                                <div className="mt-5 grid grid-cols-2 gap-3">
                                    <M3eButton variant="outlined" onClick={handleGoogleLogin} className="w-full">
                                        <img slot="icon" src="/google-logo.svg" alt="" className="h-4 w-4" />
                                        Google
                                    </M3eButton>
                                    <M3eButton variant="outlined" onClick={handleGithubLogin} className="w-full">
                                        <img slot="icon" src="/github-mark.svg" alt="" className="h-4 w-4" />
                                        GitHub
                                    </M3eButton>
                                </div>
                            </div>
                        )}

                        <p className="mt-10 text-center text-xs text-[var(--m3e-on-surface-variant)]">
                            By continuing you agree to the platform's fair-play rules.
                        </p>
                    </div>
                </div>

                {/* === BRAND COLUMN === */}
                <div className="relative hidden bg-[#F4F7EA] py-10 pl-10 pr-8 lg:order-1 lg:flex lg:w-[48%] xl:pl-14">
                    <div className="relative flex w-full flex-col justify-between">
                        {/* soft colour fields */}
                        <div className="pointer-events-none absolute -right-24 -top-28 h-[420px] w-[420px] rounded-full bg-[#C9F27A] opacity-60 blur-2xl" />
                        <div className="pointer-events-none absolute -left-32 top-[38%] h-[380px] w-[380px] rounded-full bg-[#8FD3F4] opacity-50 blur-2xl" />
                        <div className="pointer-events-none absolute -bottom-36 right-[10%] h-[400px] w-[400px] rounded-full bg-[#F6D365] opacity-50 blur-2xl" />

                        <div className="relative flex items-center justify-between">
                            <Link to="/" className="flex items-center gap-3">
                                <img src="/logo.png" alt="RLabZ" className="h-10 w-10 rounded-xl" />
                                <span className="text-xl font-bold tracking-tight text-[var(--m3e-on-surface)]">RLabZ</span>
                            </Link>
                            <Link
                                to="/"
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--m3e-on-surface)]/10 bg-[var(--m3e-surface)]/70 px-4 py-2 text-xs font-semibold text-[var(--m3e-on-surface-variant)] backdrop-blur transition-colors hover:text-[var(--m3e-on-surface)]"
                            >
                                <SymbolIcon name="arrow_back" className="text-[14px]" />
                                Back to home
                            </Link>
                        </div>

                        <div className="relative max-w-md">
                            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-[#5F7D00]">Security training</p>
                            <h2 className="text-[44px] font-black leading-[1.05] tracking-tight text-[var(--m3e-on-surface)]">
                                Enter the arena.
                            </h2>
                            <p className="mt-4 text-base leading-relaxed text-[var(--m3e-on-surface-variant)]">
                                Hands-on CTF challenges, isolated labs and a live scoreboard built for students.
                            </p>

                            {/* terminal card */}
                            <div className="mt-8 w-full max-w-sm overflow-hidden rounded-2xl bg-[#0f0f0f] shadow-xl">
                                <div className="flex items-center gap-2 border-b border-white/10 bg-[#1a1a1a] px-4 py-2.5">
                                    <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                                    <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
                                    <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                                    <span className="ml-2 font-mono text-[10px] text-white/40">rlabz@euphoria</span>
                                </div>
                                <div className="space-y-1.5 p-4 font-mono text-[11px]">
                                    <div className="flex gap-2 text-white/60">
                                        <span className="text-[#C9F27A]">➜</span>
                                        <span className="text-[#8FD3F4]">~</span>
                                        <span>./auth_sequence.sh</span>
                                    </div>
                                    <div className="text-white/40">Initializing handshake...</div>
                                    <div className="text-[#C9F27A]">Connection established.</div>
                                    <div className="flex items-center gap-1 text-white/60">
                                        <span>awaiting credentials</span>
                                        <span className="inline-block h-3 w-1.5 animate-pulse bg-white/60" />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="relative space-y-3">
                            {FEATURES.map((f) => (
                                <div key={f.icon} className="flex items-center gap-3">
                                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--m3e-surface)] text-[#5F7D00] shadow-sm">
                                        <SymbolIcon name={f.icon} className="text-[18px]" />
                                    </span>
                                    <p className="text-sm text-[var(--m3e-on-surface)]">
                                        <span className="font-semibold">{f.title}</span>
                                        <span className="text-[var(--m3e-on-surface-variant)]"> - {f.text}</span>
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LoginPage;
