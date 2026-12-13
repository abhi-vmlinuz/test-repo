import { useState, useEffect } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import Layout from '@/components/Layout';
import { Loading, InlineLoading } from '@/components/Loading';
import { M3eCard } from '@m3e/react/card';
import { Button } from '@/components/M3eCompat';
import { Badge } from '@/components/M3eCompat';
import { motion, AnimatePresence } from 'framer-motion';
import SymbolIcon from '@/components/Icon';
import { Shield, CheckCircle2, Zap, ChevronUp, ExternalLink, ArrowRight, XCircle } from '@/components/MaterialIcons';
import QRCode from 'qrcode';

// VPN API is proxied through nginx at /api/vpn/ -> Nexus Engine
const VPN_API_BASE = import.meta.env.VITE_BACKEND_URL || '';

const VPNAccess = ({ user, logout }) => {
  const [vpnStatus, setVpnStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<'success' | 'failed' | null>(null);
  const [handshakeAgeSeconds, setHandshakeAgeSeconds] = useState<number | null>(null);
  const [showFAQ, setShowFAQ] = useState<number | null>(null);
  const [showQR, setShowQR] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loadingQR, setLoadingQR] = useState(false);

  useEffect(() => {
    fetchVPNStatus();
  }, []);

  const fetchVPNStatus = async () => {
    try {
      const response = await axios.get(`${VPN_API_BASE}/api/vpn/status`, {
        headers: { 'X-User-ID': user?.id }
      });
      setVpnStatus(response.data);
      if (response.data?.has_vpn) {
        setConnectionTestResult(response.data.connected ? 'success' : null);
        const age = response.data.handshake_age_seconds;
        setHandshakeAgeSeconds(typeof age === 'number' && age >= 0 ? age : null);
      }
    } catch (error: any) {
      if (error.response?.status === 404) {
        setVpnStatus({ has_vpn: false, connected: false });
      } else {
        console.error('Failed to fetch VPN status:', error);
        setVpnStatus({ has_vpn: false, connected: false });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionTestResult(null);

    try {
      // Small delay for UI feel
      await new Promise(resolve => setTimeout(resolve, 1500));

      // In a real scenario, this would call a backend endpoint that pings the VPN range
      // or simply check if the client can reach the API via the VPN IP
      const response = await axios.get(`${VPN_API_BASE}/api/vpn/test-connection`, {
        headers: { 'X-User-ID': user?.id },
        timeout: 5000
      });

      if (response.data.active) {
        const age = response.data.handshake_age_seconds;
        const validAge = typeof age === 'number' && age >= 0 ? age : null;
        setHandshakeAgeSeconds(validAge);
        setConnectionTestResult('success');
        toast.success(
          validAge !== null
            ? `Recent handshake ${validAge}s ago (3m WireGuard window)`
            : 'Recent handshake (<3m ago)'
        );
      } else {
        setHandshakeAgeSeconds(null);
        setConnectionTestResult('failed');
      }
    } catch (error) {
      setConnectionTestResult('failed');
      toast.error('Unable to verify connection');
    } finally {
      setTestingConnection(false);
    }
  };

  const handleDownloadConfig = async () => {
    setDownloading(true);
    try {
      const response = await axios.get(`${VPN_API_BASE}/api/vpn/config`, {
        headers: { 'X-User-ID': user?.id },
        responseType: 'blob'
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${user?.username || 'rlabz'}.conf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      toast.success('VPN configuration downloaded!');
      fetchVPNStatus();
    } catch (error) {
      toast.error('Failed to download VPN configuration');
    } finally {
      setDownloading(false);
    }
  };

  const handleRegenerateConfig = async () => {
    if (!confirm('This will invalidate your current configuration file. Are you sure?')) return;

    setRegenerating(true);
    try {
      await axios.post(`${VPN_API_BASE}/api/vpn/regenerate`, {}, {
        headers: { 'X-User-ID': user?.id }
      });
      setQrDataUrl(null);
      setShowQR(false);
      toast.success('VPN configuration regenerated! Download the new config.');
      fetchVPNStatus();
    } catch (error) {
      toast.error('Failed to regenerate VPN configuration');
    } finally {
      setRegenerating(false);
    }
  };

  const handleToggleQR = async () => {
    if (showQR) {
      setShowQR(false);
      return;
    }
    if (qrDataUrl) {
      setShowQR(true);
      return;
    }
    setLoadingQR(true);
    try {
      const response = await axios.get(`${VPN_API_BASE}/api/vpn/config`, {
        headers: { 'X-User-ID': user?.id },
        responseType: 'text',
      });
      const dataUrl = await QRCode.toDataURL(response.data, { width: 220, margin: 2 });
      setQrDataUrl(dataUrl);
      setShowQR(true);
      fetchVPNStatus();
    } catch (error) {
      toast.error('Failed to generate VPN QR code');
    } finally {
      setLoadingQR(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied!`);
  };

  const faqs = [
    {
      question: 'What is WireGuard VPN?',
      answer: 'WireGuard is a modern, fast, and secure VPN protocol. It creates an encrypted tunnel between your computer and our lab servers, allowing you to access challenge environments securely.'
    },
    {
      question: 'How do I install WireGuard?',
      answer: 'Download WireGuard from wireguard.com/install. It\'s available for Windows, macOS, Linux, iOS, and Android. After installing, import your configuration file.'
    },
    {
      question: 'Why do I need VPN to access challenges?',
      answer: 'The VPN provides direct access to challenge lab environments on our secure network. This allows you to interact with real services, run exploits, and practice on isolated systems without exposing them to the public internet.'
    },
    {
      question: 'Can I use the same config on multiple devices?',
      answer: 'Your VPN configuration is tied to your account. You can use the same config on multiple devices, but only one connection at a time is recommended for optimal performance.'
    }
  ];

  if (loading) {
    return (
      <Layout user={user} logout={logout}>
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loading label="Securing Connection..." size={48} />
        </div>
      </Layout>
    );
  }

  return (
    <Layout user={user} logout={logout}>
      <div className="max-w-6xl mx-auto space-y-12 pb-20">

        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[var(--m3e-outline-variant)]/30 pb-8">
          <div>
            <div className="flex items-center gap-2 text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] mb-2">
              <SymbolIcon name="verified_user" className="text-[16px]" />
              <span className="text-xs font-bold uppercase tracking-widest leading-none">Security & Access</span>
            </div>
            <h1 className="text-4xl font-black text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)] tracking-tight leading-none">Network Access</h1>
            <p className="text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] text-sm mt-4 max-w-xl leading-relaxed font-medium">
              Connect to our encrypted lab network using WireGuard. All challenge instances are isolated and require an active tunnel for direct interaction.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-[var(--app-surface-1)] dark:bg-[var(--m3e-inverse-surface)] p-1.5 rounded-xl border border-[var(--m3e-outline-variant)]/30">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-[var(--m3e-surface)] rounded-lg shadow-sm border border-[var(--m3e-outline-variant)]/30">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-bold text-[var(--m3e-on-surface)] uppercase tracking-tighter">GATEWAY ONLINE</span>
            </div>
            <div className="px-3 py-1.5">
              <span className="text-[10px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] font-mono font-bold">ZX-K8s-v2</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">

          {/* Main Dashboard Area */}
          <div className="lg:col-span-8 space-y-8">

            {/* Primary Access Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-[var(--m3e-surface)] rounded-[2rem] border border-[var(--m3e-outline-variant)]/40 shadow-xl shadow-[var(--m3e-on-surface)]/5 overflow-hidden"
            >
              <div className="bg-[var(--m3e-inverse-surface)] p-8 text-[var(--m3e-inverse-on-surface)]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div className="flex items-center gap-5">
                    <div className="w-20 h-20 bg-gradient-to-br from-[var(--m3e-inverse-surface)] to-[var(--m3e-inverse-surface)] rounded-3xl flex items-center justify-center border border-[var(--m3e-inverse-on-surface)]/20 shadow-inner">
                      <img src="/wireguard.svg" alt="WireGuard" className="w-12 h-12 grayscale brightness-200" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-black tracking-tight text-[var(--m3e-inverse-on-surface)] leading-none">WireGuard Client</h2>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-[var(--m3e-on-surface-variant)] font-mono text-xs">{user?.id?.substring(0, 13)}...</span>
                        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20 text-[10px] font-bold">READY</Badge>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end">
                    <button
                      onClick={handleRegenerateConfig}
                      className="text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-inverse-on-surface)] transition-colors text-xs font-bold flex items-center gap-1.5 mb-2"
                    >
                      {regenerating ? <InlineLoading size={12} /> : <SymbolIcon name="refresh" className="text-[12px]" />}
                      REGENERATE KEYS
                    </button>
                    <div className="flex items-center gap-3">
                      <Button
                        onClick={handleToggleQR}
                        disabled={loadingQR}
                        variant="outline"
                        className="bg-[var(--m3e-inverse-surface)] hover:bg-[var(--m3e-inverse-surface)]/90 text-[var(--m3e-inverse-on-surface)] border-[var(--m3e-inverse-on-surface)]/20 font-bold px-5 py-6 rounded-2xl transition-all flex items-center gap-2"
                      >
                        {loadingQR ? <InlineLoading /> : <SymbolIcon name="qr_code" className="text-[16px]" />}
                        {showQR ? 'HIDE QR' : 'QR CODE'}
                      </Button>
                      <Button
                        onClick={handleDownloadConfig}
                        disabled={downloading}
                        className="bg-[var(--m3e-surface)] hover:bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)] font-black px-8 py-6 rounded-2xl shadow-lg border-b-4 border-[var(--m3e-outline-variant)]/40 active:transform active:translate-y-1 active:border-b-0 transition-all flex items-center gap-3"
                      >
                        {downloading ? (
                          <InlineLoading size={20} />
                        ) : (
                          <SymbolIcon name="download" className="text-[20px]" />
                        )}
                        DOWNLOAD CONFIG
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {showQR && qrDataUrl && (
                <div className="bg-[var(--m3e-inverse-surface)] px-8 py-6 border-t border-[var(--m3e-on-surface)]/0.8 flex flex-col sm:flex-row items-center gap-6">
                  <div className="bg-[var(--m3e-surface)] p-3 rounded-2xl">
                    <img src={qrDataUrl} alt="WireGuard QR Code" className="w-44 h-44" />
                  </div>
                  <div className="text-[var(--m3e-on-surface-variant)] text-sm space-y-2">
                    <p className="font-bold text-[var(--m3e-inverse-on-surface)] uppercase tracking-wider text-xs">Scan with WireGuard Mobile App</p>
                    <p className="text-[var(--m3e-on-surface-variant)] max-w-md">
                      Open the WireGuard app on iOS or Android, tap <span className="text-[var(--m3e-on-surface)]/0.2 font-semibold">+</span> &rarr; <span className="text-[var(--m3e-on-surface)]/0.2 font-semibold">Create from QR code</span>, and scan this code to import your tunnel config.
                    </p>
                  </div>
                </div>
              )}

              <div className="p-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Left Column: Connection Details */}
                  <div className="space-y-6">
                    <h3 className="text-xs font-black text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] uppercase tracking-widest flex items-center gap-2">
                      <SymbolIcon name="dns" className="text-[12px]" /> Endpoint Metadata
                    </h3>

                    <div className="space-y-4">
                      <div className="group bg-[var(--app-surface-1)] dark:bg-[var(--m3e-inverse-surface)]/50 p-4 rounded-2xl border border-[var(--m3e-outline-variant)]/30 hover:bg-[var(--m3e-surface)] dark:hover:bg-[var(--m3e-inverse-surface)] hover:border-[var(--m3e-outline-variant)]/40 transition-all">
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-[10px] font-bold text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">Internal Virtual IP</label>
                          <button onClick={() => copyToClipboard(vpnStatus?.vpn_ip || '0.0.0.0', 'IP')} className="opacity-0 group-hover:opacity-100 transition-opacity">
                            <SymbolIcon name="content_copy" className="text-[12px] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]" />
                          </button>
                        </div>
                        <p className="text-xl font-mono font-bold text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)] tracking-tight">{vpnStatus?.vpn_ip || '0.0.0.0'}</p>
                      </div>

                      <div className="bg-[var(--app-surface-1)] dark:bg-[var(--m3e-inverse-surface)]/50 p-4 rounded-2xl border border-[var(--m3e-outline-variant)]/30 transition-all">
                        <label className="text-[10px] font-bold text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">Active Resource Routes</label>
                        <p className="text-xl font-mono font-bold text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)] tracking-tight">{vpnStatus?.allowed_pod_ips?.length || 0}</p>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Connection Test (User Requested) */}
                  <div className="space-y-6">
                    <h3 className="text-xs font-black text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] uppercase tracking-widest flex items-center gap-2">
                      <SymbolIcon name="monitoring" className="text-[12px]" /> Connection Status
                    </h3>

                    <div className="bg-[var(--app-surface-1)] dark:bg-[var(--m3e-inverse-surface)]/50 rounded-3xl border border-[var(--m3e-outline-variant)]/30 p-6 flex flex-col items-center justify-center text-center space-y-4 min-h-[160px]">
                      <AnimatePresence mode="wait">
                        {testingConnection ? (
                          <motion.div
                            key="testing"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            className="flex flex-col items-center"
                          >
                            <Loading label="PINGING GATEWAY..." size={40} className="mb-3" />
                          </motion.div>
                        ) : connectionTestResult === 'success' ? (
                          <motion.div
                            key="success"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="flex flex-col items-center"
                          >
                            <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-950/30 rounded-full flex items-center justify-center mb-3">
                              <SymbolIcon name="wifi" className="text-[24px] text-emerald-600 dark:text-emerald-400" />
                            </div>
                            <Badge variant="default" className="bg-emerald-500 text-[var(--m3e-inverse-on-surface)] border-0 font-bold mb-1">RECENT HANDSHAKE</Badge>
                            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                              {handshakeAgeSeconds !== null
                                ? `${handshakeAgeSeconds}s ago (3m window)`
                                : 'SEEN WITHIN 3M WINDOW'}
                            </p>
                          </motion.div>
                        ) : connectionTestResult === 'failed' ? (
                          <motion.div
                            key="failed"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="flex flex-col items-center"
                          >
                            <div className="w-12 h-12 bg-red-100 dark:bg-red-950/30 rounded-full flex items-center justify-center mb-3">
                              <SymbolIcon name="wifi_off" className="text-[24px] text-red-600 dark:text-red-400" />
                            </div>
                            <Badge variant="destructive" className="bg-red-500 text-[var(--m3e-inverse-on-surface)] border-0 font-bold mb-1">NOT DETECTED</Badge>
                            <p className="text-[10px] text-red-600 dark:text-red-400 font-bold">VERIFY CLIENT CONFIG</p>
                          </motion.div>
                        ) : (
                          <motion.div
                            key="idle"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex flex-col items-center"
                          >
                            <div className="w-12 h-12 bg-[var(--app-surface-3)] rounded-full flex items-center justify-center mb-3">
                              <SymbolIcon name="monitoring" className="text-[24px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)]" />
                            </div>
                            <p className="text-xs text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] font-medium max-w-[140px] mb-4">Click below to verify your tunnel status</p>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {!testingConnection && (
                        <Button
                          onClick={handleTestConnection}
                          className="w-full bg-[var(--m3e-inverse-surface)] dark:bg-[var(--app-surface-2)] text-[var(--m3e-inverse-on-surface)] dark:text-[var(--m3e-on-surface)] font-black rounded-xl transition-all h-12 hover:opacity-90 uppercase tracking-widest text-xs"
                        >
                          TEST CONNECTION
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Attack Box / Playground Section */}
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2 }}
              className="bg-[var(--app-surface-1)] border border-[var(--m3e-outline-variant)]/40 rounded-[2rem] p-8 flex flex-col md:flex-row items-center gap-8 relative overflow-hidden group"
            >
              <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:opacity-10 transition-opacity">
                <SymbolIcon name="terminal" className="text-[128px] text-[var(--m3e-on-surface)]" />
              </div>

              <div className="w-20 h-20 bg-[var(--m3e-surface)] dark:bg-[var(--m3e-inverse-surface)] rounded-3xl flex items-center justify-center border border-[var(--m3e-outline-variant)]/40 shadow-sm flex-shrink-0">
                <SymbolIcon name="monitor" className="text-[40px] text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)]" />
              </div>

              <div className="flex-1 text-center md:text-left">
                <div className="flex items-center justify-center md:justify-start gap-2 mb-2">
                  <h3 className="text-xl font-black text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)] leading-none">Virtual Attack Box</h3>
                  <Badge variant="outline" className="text-[10px] border-[var(--m3e-outline-variant)]/60 text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] font-black uppercase tracking-widest">COMING SOON</Badge>
                </div>
                <p className="text-sm text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] max-w-md leading-relaxed font-medium">
                  Need an isolated environment? Launch a persistent Kali Linux instance directly in your browser. Fully networked and pre-configured with industry tools.
                </p>
              </div>

              <Button disabled className="bg-[var(--app-surface-3)] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] px-8 py-6 rounded-2xl cursor-not-allowed font-black uppercase tracking-widest text-xs">
                LAUNCH LAB
              </Button>
            </motion.div>

            {/* CLI Connection Guide */}
            <div className="bg-[var(--m3e-surface)] dark:bg-[var(--m3e-inverse-surface)] rounded-[2.5rem] p-8 border-2 border-[var(--m3e-outline-variant)]/40 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-5">
                <SymbolIcon name="terminal" className="text-[48px] text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)]" />
              </div>

              <h3 className="text-lg font-black text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)] mb-6 flex items-center gap-2">
                <SymbolIcon name="terminal" className="text-[16px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)]" /> CLI Connection
              </h3>

              <div className="space-y-6">
                {/* Linux */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Badge variant="secondary" className="bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)] font-bold text-[10px]">LINUX</Badge>
                  </div>
                  <div className="bg-[var(--app-surface-1)] rounded-xl p-4 space-y-2">
                    <pre className="text-[10px] font-mono text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] leading-relaxed overflow-x-auto">
{`# Install WireGuard
sudo apt install wireguard  # Ubuntu/Debian
sudo dnf install wireguard-tools  # Fedora

# Copy config to /etc/wireguard/
sudo cp ~/Downloads/<username>.conf /etc/wireguard/<username>.conf

# Connect using interface name (without .conf)
sudo wg-quick up <username>`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`sudo cp ~/Downloads/${user?.username || 'your_username'}.conf /etc/wireguard/${user?.username || 'your_username'}.conf\nsudo wg-quick up ${user?.username || 'your_username'}`, 'Linux commands')}
                      className="flex items-center gap-1.5 text-[10px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] transition-colors font-bold uppercase tracking-wider"
                    >
                      <SymbolIcon name="content_copy" className="text-[12px]" /> COPY
                    </button>
                  </div>
                </div>

                {/* macOS */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Badge variant="secondary" className="bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)] font-bold text-[10px]">macOS</Badge>
                  </div>
                  <div className="bg-[var(--app-surface-1)] rounded-xl p-4 space-y-2">
                    <pre className="text-[10px] font-mono text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] leading-relaxed overflow-x-auto">
{`# Install WireGuard via Homebrew
brew install wireguard-tools

# Copy config (create directory if needed)
sudo mkdir -p /usr/local/etc/wireguard
sudo cp ~/Downloads/<username>.conf /usr/local/etc/wireguard/<username>.conf

# Connect
sudo wg-quick up <username>`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`brew install wireguard-tools\nsudo mkdir -p /usr/local/etc/wireguard\nsudo cp ~/Downloads/${user?.username || 'your_username'}.conf /usr/local/etc/wireguard/${user?.username || 'your_username'}.conf\nsudo wg-quick up ${user?.username || 'your_username'}`, 'macOS commands')}
                      className="flex items-center gap-1.5 text-[10px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] transition-colors font-bold uppercase tracking-wider"
                    >
                      <SymbolIcon name="content_copy" className="text-[12px]" /> COPY
                    </button>
                  </div>
                </div>

                {/* Windows */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Badge variant="secondary" className="bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)] font-bold text-[10px]">WINDOWS</Badge>
                  </div>
                  <div className="bg-[var(--app-surface-1)] rounded-xl p-4 space-y-2">
                    <pre className="text-[10px] font-mono text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] leading-relaxed overflow-x-auto">
{`# Download WireGuard installer from wireguard.com

# Move config to WireGuard config folder
Move-Item -Path "$env:USERPROFILE\\Downloads\\<username>.conf" \\
  -Destination "$env:APPDATA\\WireGuard\\Configs\\<username>.conf"

# Or copy manually:
# C:\\Users\\YourUsername\\AppData\\Roaming\\WireGuard\\Configs\\

# Connect via WireGuard GUI app`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`Move-Item -Path "$env:USERPROFILE\\\\Downloads\\\\${user?.username || 'your_username'}.conf" -Destination "$env:APPDATA\\\\WireGuard\\\\Configs\\\\${user?.username || 'your_username'}.conf"`, 'Windows commands')}
                      className="flex items-center gap-1.5 text-[10px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] transition-colors font-bold uppercase tracking-wider"
                    >
                      <SymbolIcon name="content_copy" className="text-[12px]" /> COPY
                    </button>
                  </div>
                </div>

                {/* Alternative: Absolute Path */}
                <div className="pt-4 border-t border-[var(--m3e-outline-variant)]/40">
                  <div className="flex items-center gap-2 mb-3">
                    <Badge variant="outline" className="border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400 font-bold text-[10px]">ALTERNATIVE</Badge>
                  </div>
                  <div className="bg-amber-50 dark:bg-amber-950/20 rounded-xl p-4 border border-amber-200 dark:border-amber-900">
                    <p className="text-[10px] text-amber-800 dark:text-amber-300 mb-2 font-medium leading-relaxed">
                      Use absolute path if you don't want to copy to /etc/wireguard:
                    </p>
                    <pre className="text-[10px] font-mono text-amber-900 dark:text-amber-200 leading-relaxed overflow-x-auto">
{`sudo wg-quick up /full/path/to/<username>.conf`}
                    </pre>
                  </div>
                </div>

                {/* Disconnect */}
                <div className="pt-4 border-t border-[var(--m3e-outline-variant)]/40">
                  <p className="text-[10px] font-bold text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] uppercase tracking-wider mb-2">DISCONNECT</p>
                  <div className="bg-red-50 dark:bg-red-950/20 rounded-xl p-4 border border-red-200 dark:border-red-900">
                    <code className="block text-[10px] font-mono text-red-900 dark:text-red-200">
                      sudo wg-quick down {user?.username || 'rlabz'}
                    </code>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar Area */}
          <div className="lg:col-span-4 space-y-8">

            {/* Detailed Stats */}
            {/* Detailed Stats */}
            <M3eCard variant="outlined" className="overflow-hidden">
              <div className="bg-[var(--app-surface-1)] px-6 py-4 border-b border-[var(--m3e-outline-variant)]/30">
                <h3 className="text-xs font-black text-[var(--m3e-on-surface)] uppercase tracking-widest flex items-center gap-2 leading-none">
                  <SymbolIcon name="public" className="text-[12px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)]" /> Network Topology
                </h3>
              </div>
              <div className="p-6">
                <div className="space-y-5">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] font-medium tracking-tight">VPN Range</span>
                    <span className="font-mono font-bold text-[var(--m3e-on-surface)] tabular-nums">10.8.0.0/24</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] font-medium tracking-tight">Lab Network</span>
                    <span className="font-mono font-bold text-[var(--m3e-on-surface)] tabular-nums">10.42.0.0/16</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] font-medium tracking-tight">Protocol</span>
                    <Badge variant="secondary" className="bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)] font-mono text-[10px] font-bold border-[var(--m3e-outline-variant)]/40">WireGuard</Badge>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] font-medium tracking-tight">Standard Port</span>
                    <span className="font-mono font-bold text-[var(--m3e-on-surface)] tabular-nums">51820 / UDP</span>
                  </div>
                  <div className="pt-4 mt-4 border-t border-[var(--m3e-outline-variant)]/30">
                    <div className="flex items-start gap-3 text-[10px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] leading-relaxed font-medium">
                      <SymbolIcon name="lock" className="text-[16px] mt-0.5 flex-shrink-0" />
                      <span>End-to-end encryption enforced via <span className="font-bold text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)]">ChaCha20/Poly1305</span>.</span>
                    </div>
                  </div>
                </div>
              </div>
            </M3eCard>

            {/* Quick Setup Guide - GUI */}
            <div className="bg-[var(--m3e-inverse-surface)] rounded-[2.5rem] p-8 text-[var(--m3e-inverse-on-surface)] relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                <SymbolIcon name="monitor" className="text-[48px] text-[var(--m3e-inverse-on-surface)]" />
              </div>

              <h3 className="text-lg font-black text-[var(--m3e-inverse-on-surface)] mb-6 flex items-center gap-2">
                <SymbolIcon name="monitor" className="text-[16px] text-[var(--m3e-on-surface-variant)]" /> GUI Setup
              </h3>

              <div className="space-y-8 relative">
                <div className="flex gap-4">
                  <div className="w-6 h-6 rounded-full bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] border border-[var(--m3e-inverse-on-surface)]/20 flex items-center justify-center text-[10px] font-black shrink-0 shadow-lg">1</div>
                  <p className="text-[11px] text-[var(--m3e-on-surface-variant)] leading-relaxed font-medium">Install WireGuard from <a href="https://wireguard.com" className="text-[var(--m3e-inverse-on-surface)] underline font-bold hover:text-[var(--m3e-inverse-on-surface)]/80 transition-colors" target="_blank" rel="noopener noreferrer">wireguard.com</a></p>
                </div>
                <div className="flex gap-4">
                  <div className="w-6 h-6 rounded-full bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] border border-[var(--m3e-inverse-on-surface)]/20 flex items-center justify-center text-[10px] font-black shrink-0 shadow-lg">2</div>
                  <p className="text-[11px] text-[var(--m3e-on-surface-variant)] leading-relaxed font-medium">Download your <code className="bg-[var(--m3e-inverse-surface)] px-1.5 py-0.5 rounded text-[var(--m3e-inverse-on-surface)] border border-[var(--m3e-inverse-on-surface)]/20 font-mono text-[10px]">.conf</code> bundle using the dashboard button.</p>
                </div>
                <div className="flex gap-4">
                  <div className="w-6 h-6 rounded-full bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] border border-[var(--m3e-inverse-on-surface)]/20 flex items-center justify-center text-[10px] font-black shrink-0 shadow-lg">3</div>
                  <p className="text-[11px] text-[var(--m3e-on-surface-variant)] leading-relaxed font-medium">Import config into your client and click <span className="text-[var(--m3e-inverse-on-surface)] font-bold tracking-tight">Activate</span>.</p>
                </div>
              </div>
            </div>

          </div>
        </div>

        {/* FAQ Section */}
        <div className="max-w-4xl pt-10 border-t border-[var(--m3e-outline-variant)]/30">
          <h3 className="text-2xl font-black text-[var(--m3e-on-surface)] dark:text-[var(--m3e-inverse-on-surface)] mb-8 flex items-center gap-3">
            <SymbolIcon name="help" className="text-[24px] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface)]" /> Infrastructure Q&A
          </h3>

          <div className="space-y-4">
            {faqs.map((faq, index) => (
              <M3eCard
                key={index}
                variant={showFAQ === index ? 'filled' : 'outlined'}
                className="group transition-all duration-300"
              >
                <button
                  onClick={() => setShowFAQ(showFAQ === index ? null : index)}
                  className="w-full flex items-center justify-between p-6 text-left"
                >
                  <span className="font-bold text-[var(--m3e-on-surface)] underline decoration-[var(--m3e-inverse-on-surface)] underline-offset-8 decoration-2">{faq.question}</span>
                  <div className={`p-2 rounded-xl transition-all ${showFAQ === index ? 'bg-[var(--m3e-inverse-surface)] dark:bg-[var(--m3e-surface)] text-[var(--m3e-inverse-on-surface)] dark:text-[var(--m3e-on-surface)] rotate-180' : 'bg-[var(--app-surface-1)] text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] group-hover:bg-[var(--app-surface-2)]'}`}>
                    <SymbolIcon name="expand_more" className="text-[16px]" />
                  </div>
                </button>
                <AnimatePresence>
                  {showFAQ === index && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="px-6 pb-6 text-sm text-[var(--m3e-on-surface-variant)] dark:text-[var(--m3e-on-surface-variant)] leading-relaxed max-w-3xl font-medium">
                        {faq.answer}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </M3eCard>
            ))}
          </div>
        </div>

      </div>
    </Layout>
  );
};

export default VPNAccess;
