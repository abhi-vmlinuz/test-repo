import { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from '../App';
import Layout from '@/components/Layout';
import { Loading, InlineLoading } from '@/components/Loading';
import { M3eCard } from '@m3e/react/card';
import { M3eButton } from '@m3e/react/button';
import { M3eBadge } from '@m3e/react/badge';
import { M3eFilterChip, M3eFilterChipSet } from '@m3e/react/chips';
import { M3eIconButton } from '@m3e/react/icon-button';
import { M3eCallout } from '@m3e/react/callout';
import { motion, AnimatePresence } from 'framer-motion';
import SymbolIcon from '@/components/Icon';
import QRCode from 'qrcode';

// VPN API is proxied through nginx at /api/vpn/ -> Nexus Engine
const VPN_API_BASE = import.meta.env.VITE_BACKEND_URL || '';

type PlatformCommand = { cmd: string; note?: string };
type PlatformStep = { title: string; hint?: string; commands: PlatformCommand[] };
type Platform = { id: string; label: string; icon: string; steps: PlatformStep[] };

const PLATFORMS: Platform[] = [
  {
    id: 'linux',
    label: 'Linux',
    icon: 'terminal',
    steps: [
      {
        title: 'Install WireGuard',
        commands: [
          { cmd: 'sudo apt install wireguard', note: 'Debian / Ubuntu' },
          { cmd: 'sudo dnf install wireguard-tools', note: 'Fedora' },
        ],
      },
      {
        title: 'Move the config into place',
        commands: [{ cmd: 'sudo cp ~/Downloads/<username>.conf /etc/wireguard/<username>.conf' }],
      },
      {
        title: 'Connect',
        commands: [{ cmd: 'sudo wg-quick up <username>' }],
      },
      {
        title: 'Disconnect',
        commands: [{ cmd: 'sudo wg-quick down <username>' }],
      },
    ],
  },
  {
    id: 'macos',
    label: 'macOS',
    icon: 'laptop_mac',
    steps: [
      {
        title: 'Install WireGuard tools',
        commands: [{ cmd: 'brew install wireguard-tools' }],
      },
      {
        title: 'Create the config folder',
        commands: [{ cmd: 'sudo mkdir -p /usr/local/etc/wireguard' }],
      },
      {
        title: 'Move the config into place',
        commands: [{ cmd: 'sudo cp ~/Downloads/<username>.conf /usr/local/etc/wireguard/<username>.conf' }],
      },
      {
        title: 'Connect',
        commands: [{ cmd: 'sudo wg-quick up <username>' }],
      },
    ],
  },
  {
    id: 'windows',
    label: 'Windows',
    icon: 'desktop_windows',
    steps: [
      {
        title: 'Install the WireGuard client',
        hint: 'Download the installer from wireguard.com/install.',
        commands: [],
      },
      {
        title: 'Import your config',
        hint: 'In the app: Add Tunnel -> Import from file. Or move it into the configs folder:',
        commands: [
          { cmd: 'Move-Item "$env:USERPROFILE\\Downloads\\<username>.conf" "$env:APPDATA\\WireGuard\\Configs\\<username>.conf"' },
        ],
      },
      {
        title: 'Activate the tunnel',
        hint: 'Open the WireGuard window and click Activate. Disconnect the same way.',
        commands: [],
      },
    ],
  },
];

const VPNAccess = ({ user, logout }) => {
  const [vpnStatus, setVpnStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<'success' | 'failed' | null>(null);
  const [handshakeAgeSeconds, setHandshakeAgeSeconds] = useState<number | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [showQR, setShowQR] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loadingQR, setLoadingQR] = useState(false);
  const [activePlatform, setActivePlatform] = useState('linux');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    fetchVPNStatus();
  }, []);

  const fetchVPNStatus = async () => {
    try {
      const response = await axios.get(`${VPN_API_BASE}/api/vpn/status`, {
        headers: { 'X-User-ID': user?.id },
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
      const response = await axios.get(`${VPN_API_BASE}/api/vpn/test-connection`, {
        headers: { 'X-User-ID': user?.id },
        timeout: 5000,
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
        responseType: 'blob',
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${user?.username || 'rlabz'}.conf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      toast.success('VPN configuration downloaded');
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
        headers: { 'X-User-ID': user?.id },
      });
      setQrDataUrl(null);
      setShowQR(false);
      toast.success('VPN configuration regenerated - download the new config');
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
    toast.success(`${label} copied`);
  };

  const copyCommand = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(current => (current === key ? null : current)), 1600);
  };

  const faqs = [
    {
      question: 'What is WireGuard VPN?',
      answer: 'WireGuard is a modern, fast, and secure VPN protocol. It creates an encrypted tunnel between your computer and our lab servers, allowing you to access challenge environments securely.',
    },
    {
      question: 'How do I install WireGuard?',
      answer: "Download WireGuard from wireguard.com/install. It's available for Windows, macOS, Linux, iOS, and Android. After installing, import your configuration file.",
    },
    {
      question: 'Why do I need VPN to access challenges?',
      answer: 'The VPN provides direct access to challenge lab environments on our secure network. This allows you to interact with real services, run exploits, and practice on isolated systems without exposing them to the public internet.',
    },
    {
      question: 'Can I use the same config on multiple devices?',
      answer: 'Your VPN configuration is tied to your account. You can use the same config on multiple devices, but only one connection at a time is recommended for optimal performance.',
    },
  ];

  const connected = Boolean(vpnStatus?.connected);
  const hasVpn = Boolean(vpnStatus?.has_vpn);
  const vpnIp = vpnStatus?.vpn_ip || null;
  const routeCount = Array.isArray(vpnStatus?.allowed_pod_ips) ? vpnStatus.allowed_pod_ips.length : 0;
  const platform = PLATFORMS.find(p => p.id === activePlatform) || PLATFORMS[0];
  const username = user?.username || 'your_username';
  const fillCommand = (cmd: string) => cmd.split('<username>').join(username);

  if (loading) {
    return (
      <Layout user={user} logout={logout}>
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loading label="Securing connection..." size={48} />
        </div>
      </Layout>
    );
  }

  return (
    <Layout user={user} logout={logout}>
      <div className="mx-auto max-w-6xl space-y-8 pb-20">

        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--m3e-outline-variant)]/30 pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[var(--m3e-on-surface-variant)]">
              <SymbolIcon name="verified_user" className="text-[16px]" />
              <span className="text-xs font-bold uppercase leading-none tracking-widest">Security &amp; Access</span>
            </div>
            <h1 className="text-3xl font-black leading-none tracking-tight text-[var(--m3e-on-surface)] sm:text-4xl">VPN Access</h1>
            <p className="mt-4 max-w-xl text-sm font-medium leading-relaxed text-[var(--m3e-on-surface-variant)]">
              Connect to the lab network with WireGuard to reach challenge instances directly.
            </p>
          </div>

          {hasVpn && (
            <M3eBadge
              style={{
                '--m3e-badge-container-color': connected ? 'var(--m3e-tertiary-container)' : 'var(--app-surface-2)',
                '--m3e-badge-color': connected ? 'var(--m3e-on-tertiary-container)' : 'var(--m3e-on-surface-variant)',
              } as React.CSSProperties}
            >
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-[var(--m3e-primary)]' : 'bg-[var(--m3e-outline)]'}`} />
                {connected ? 'Tunnel active' : 'Tunnel inactive'}
              </span>
            </M3eBadge>
          )}
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">

          {/* Main column */}
          <div className="space-y-6 lg:col-span-8">

            {/* Configuration card */}
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
              <M3eCard variant="outlined" className="m3e-card-tonal overflow-hidden">
                <div className="p-6 sm:p-8">
                  <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-center gap-4">
                      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                        <SymbolIcon name="vpn_key" className="text-[26px]" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-xl font-bold leading-tight text-[var(--m3e-on-surface)]">WireGuard configuration</h2>
                        <p className="mt-1 text-xs text-[var(--m3e-on-surface-variant)]">
                          Your personal tunnel - one config per account.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <M3eButton variant="filled" onClick={handleDownloadConfig} disabled={downloading}>
                        <span className="inline-flex items-center gap-2">
                          {downloading ? <InlineLoading size={16} /> : <SymbolIcon name="download" className="text-[16px]" />}
                          Download .conf
                        </span>
                      </M3eButton>
                      <M3eButton variant="tonal" onClick={handleToggleQR} disabled={loadingQR}>
                        <span className="inline-flex items-center gap-2">
                          {loadingQR ? <InlineLoading size={16} /> : <SymbolIcon name="qr_code" className="text-[16px]" />}
                          {showQR ? 'Hide QR' : 'QR code'}
                        </span>
                      </M3eButton>
                    </div>
                  </div>

                  {/* Assigned address */}
                  <div className="mt-6 flex flex-col gap-3 rounded-2xl bg-[var(--app-surface-2)] p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--m3e-on-surface-variant)]">Tunnel address</p>
                      <p className="truncate font-mono text-lg font-bold text-[var(--m3e-on-surface)]">{vpnIp || 'Not assigned yet'}</p>
                    </div>
                    {vpnIp && (
                      <M3eIconButton variant="standard" aria-label="Copy tunnel address" onClick={() => copyToClipboard(vpnIp, 'Address')}>
                        <SymbolIcon name="content_copy" className="text-[18px]" />
                      </M3eIconButton>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--m3e-on-surface-variant)]">
                    <span className="inline-flex items-center gap-1.5">
                      <SymbolIcon name="lock" className="text-[14px]" />
                      WireGuard, ChaCha20-Poly1305
                    </span>
                    <button
                      onClick={handleRegenerateConfig}
                      disabled={regenerating}
                      className="inline-flex items-center gap-1.5 font-bold text-[var(--m3e-error)] transition-opacity hover:opacity-80 disabled:opacity-50"
                    >
                      {regenerating ? <InlineLoading size={12} /> : <SymbolIcon name="autorenew" className="text-[14px]" />}
                      Regenerate keys
                    </button>
                  </div>
                </div>

                <AnimatePresence>
                  {showQR && qrDataUrl && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden border-t border-[var(--m3e-outline-variant)]/30"
                    >
                      <div className="flex flex-col items-center gap-6 p-6 sm:flex-row sm:p-8">
                        <div className="rounded-2xl bg-white p-3 shadow-sm">
                          <img src={qrDataUrl} alt="WireGuard QR code" className="h-44 w-44" />
                        </div>
                        <div className="max-w-sm space-y-2 text-center sm:text-left">
                          <p className="text-xs font-bold uppercase tracking-wider text-[var(--m3e-on-surface)]">Scan with the WireGuard app</p>
                          <p className="text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">
                            On iOS or Android open WireGuard, tap <span className="font-semibold text-[var(--m3e-on-surface)]">+</span> →
                            <span className="font-semibold text-[var(--m3e-on-surface)]"> Create from QR code</span> and scan this code.
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </M3eCard>
            </motion.div>

            {/* Connection check */}
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <M3eCard variant="outlined" className="m3e-card-tonal overflow-hidden">
                <div className="p-6 sm:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-bold text-[var(--m3e-on-surface)]">
                        <SymbolIcon name="monitoring" className="text-[18px] text-[var(--m3e-on-surface-variant)]" />
                        Connection check
                      </h2>
                      <p className="mt-1 max-w-md text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">
                        Checks whether your device completed a WireGuard handshake in the last 3 minutes.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-h-[44px] items-center gap-3">
                      <AnimatePresence mode="wait">
                        {testingConnection ? (
                          <motion.div key="testing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3">
                            <InlineLoading size={20} />
                            <span className="text-sm text-[var(--m3e-on-surface-variant)]">Checking handshake...</span>
                          </motion.div>
                        ) : connectionTestResult === 'success' ? (
                          <motion.div key="ok" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3">
                            <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--m3e-tertiary-container)] text-[var(--m3e-on-tertiary-container)]">
                              <SymbolIcon name="check" className="text-[20px]" />
                            </span>
                            <div>
                              <p className="text-sm font-bold text-[var(--m3e-on-surface)]">Tunnel detected</p>
                              <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                                {handshakeAgeSeconds !== null ? `Last handshake ${handshakeAgeSeconds}s ago` : 'Handshake within the last 3 minutes'}
                              </p>
                            </div>
                          </motion.div>
                        ) : connectionTestResult === 'failed' ? (
                          <motion.div key="fail" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3">
                            <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--m3e-error-container)] text-[var(--m3e-on-error-container)]">
                              <SymbolIcon name="wifi_off" className="text-[20px]" />
                            </span>
                            <div>
                              <p className="text-sm font-bold text-[var(--m3e-on-surface)]">No recent handshake</p>
                              <p className="text-xs text-[var(--m3e-on-surface-variant)]">Make sure your client is connected.</p>
                            </div>
                          </motion.div>
                        ) : (
                          <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3">
                            <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)]">
                              <SymbolIcon name="wifi" className="text-[20px]" />
                            </span>
                            <p className="text-sm text-[var(--m3e-on-surface-variant)]">Not checked yet.</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <M3eButton variant="outlined" onClick={handleTestConnection} disabled={testingConnection}>
                      <span className="inline-flex items-center gap-2">
                        <SymbolIcon name="network_check" className="text-[16px]" />
                        Test connection
                      </span>
                    </M3eButton>
                  </div>
                </div>
              </M3eCard>
            </motion.div>

            {/* CLI guide */}
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
              <M3eCard variant="outlined" className="m3e-card-tonal overflow-hidden">
                <div className="p-6 sm:p-8">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-2xl font-bold tracking-tight text-[var(--m3e-on-surface)]">Connect from the CLI</h2>
                    <span className="inline-flex items-center rounded-full border border-[var(--m3e-outline-variant)] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">
                      WireGuard
                    </span>
                  </div>
                  <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">
                    Pick your platform. Every command is ready to copy, already filled in with
                    your account name.
                  </p>

                  <M3eFilterChipSet className="mt-6">
                    {PLATFORMS.map(p => (
                      <M3eFilterChip
                        key={p.id}
                        selected={activePlatform === p.id}
                        onClick={() => setActivePlatform(p.id)}
                      >
                        <span className="inline-flex items-center gap-2">
                          <SymbolIcon name={p.icon} className="text-[16px]" />
                          {p.label}
                        </span>
                      </M3eFilterChip>
                    ))}
                  </M3eFilterChipSet>

                  <div className="mt-6 space-y-7">
                    {platform.steps.map((step, stepIndex) => (
                      <div key={step.title}>
                        <div className="mb-2 flex items-baseline gap-2.5">
                          <span className="font-mono text-[11px] font-bold text-[var(--m3e-on-surface-variant)]">
                            {String(stepIndex + 1).padStart(2, '0')}
                          </span>
                          <h3 className="text-sm font-bold text-[var(--m3e-on-surface)]">{step.title}</h3>
                        </div>
                        {step.hint && (
                          <p className="mb-2 text-xs leading-relaxed text-[var(--m3e-on-surface-variant)]">{step.hint}</p>
                        )}
                        <div className="space-y-2">
                          {step.commands.map((command, commandIndex) => {
                            const text = fillCommand(command.cmd);
                            const key = `${platform.id}-${stepIndex}-${commandIndex}`;
                            return (
                              <div
                                key={key}
                                className="flex items-center gap-2 rounded-2xl border border-[var(--m3e-outline-variant)]/60 bg-[var(--app-surface-2)] py-2 pl-4 pr-1.5"
                              >
                                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap bg-transparent px-0 py-1 font-mono text-[12.5px] leading-6 text-[var(--m3e-on-surface)]">
                                  {text}
                                </code>
                                {command.note && (
                                  <span className="hidden shrink-0 text-[10px] font-bold uppercase tracking-wide text-[var(--m3e-on-surface-variant)] sm:inline">
                                    {command.note}
                                  </span>
                                )}
                                <M3eIconButton
                                  variant="standard"
                                  aria-label="Copy command"
                                  onClick={() => copyCommand(text, key)}
                                >
                                  <SymbolIcon
                                    name={copiedKey === key ? 'check' : 'content_copy'}
                                    className="text-[16px]"
                                  />
                                </M3eIconButton>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  <M3eCallout variant="secondary" className="mt-4">
                    <SymbolIcon slot="icon" name="bolt" />
                    <span className="leading-relaxed">
                      Short on time? Run{' '}
                      <code className="rounded bg-[var(--m3e-on-primary-container)]/10 px-1.5 py-0.5 font-mono text-[11px]">
                        wg-quick up /full/path/to/{user?.username || 'you'}.conf
                      </code>{' '}
                      without copying the file into{' '}
                      <code className="rounded bg-[var(--m3e-on-primary-container)]/10 px-1.5 py-0.5 font-mono text-[11px]">
                        /etc/wireguard
                      </code>
                    </span>
                  </M3eCallout>
                </div>
              </M3eCard>
            </motion.div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6 lg:col-span-4">

            {/* Session details - only real values from the API */}
            <M3eCard variant="outlined" className="m3e-card-tonal overflow-hidden">
              <div className="p-6">
                <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Your tunnel</h3>
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-[var(--m3e-on-surface-variant)]">Address</span>
                    <span className="truncate font-mono font-bold text-[var(--m3e-on-surface)]">{vpnIp || 'Not assigned'}</span>
                  </div>
                  {routeCount > 0 && (
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-[var(--m3e-on-surface-variant)]">Reachable targets</span>
                      <span className="font-mono font-bold text-[var(--m3e-on-surface)]">{routeCount}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-[var(--m3e-on-surface-variant)]">Protocol</span>
                    <span className="font-mono font-bold text-[var(--m3e-on-surface)]">WireGuard</span>
                  </div>
                </div>

                {!hasVpn && (
                  <M3eCallout variant="secondary" className="mt-5">
                    <SymbolIcon slot="icon" name="info" />
                    No configuration has been issued to this account yet - download one to get started.
                  </M3eCallout>
                )}
              </div>
            </M3eCard>

            {/* Setup steps */}
            <M3eCard variant="outlined" className="m3e-card-tonal overflow-hidden">
              <div className="p-6">
                <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">Setup</h3>
                <ol className="mt-4 space-y-4">
                  {[
                    { icon: 'download', title: 'Install WireGuard', text: 'Grab the client for your OS from wireguard.com/install.' },
                    { icon: 'file_save', title: 'Import the config', text: 'Download the .conf file or scan the QR code in the mobile app.' },
                    { icon: 'power_settings_new', title: 'Activate the tunnel', text: 'Toggle the tunnel on, then run the connection check above.' },
                  ].map((step, i) => (
                    <li key={step.title} className="flex gap-3">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)]">
                        <SymbolIcon name={step.icon} className="text-[16px]" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--m3e-on-surface)]">{i + 1}. {step.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--m3e-on-surface-variant)]">{step.text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <a
                  href="https://www.wireguard.com/install/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--m3e-primary)] underline-offset-4 hover:underline"
                >
                  wireguard.com/install
                  <SymbolIcon name="open_in_new" className="text-[14px]" />
                </a>
              </div>
            </M3eCard>

            {/* FAQ - sits in the sidebar so the page has no dead column */}
            <M3eCard variant="outlined" className="m3e-card-tonal overflow-hidden">
              <div className="p-5">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--m3e-on-surface-variant)]">
                  <SymbolIcon name="help" className="text-[16px]" />
                  Questions
                </h3>
              </div>
              <div className="divide-y divide-[var(--m3e-outline-variant)]/30">
                {faqs.map((faq, index) => (
                  <div key={faq.question}>
                    <button
                      onClick={() => setOpenFaq(openFaq === index ? null : index)}
                      className="flex w-full items-start justify-between gap-3 px-5 py-3 text-left"
                    >
                      <span className="text-sm font-medium leading-snug text-[var(--m3e-on-surface)]">{faq.question}</span>
                      <SymbolIcon
                        name="expand_more"
                        className={`mt-0.5 shrink-0 text-[18px] text-[var(--m3e-on-surface-variant)] transition-transform ${openFaq === index ? 'rotate-180' : ''}`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {openFaq === index && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <p className="px-5 pb-4 text-xs leading-relaxed text-[var(--m3e-on-surface-variant)]">{faq.answer}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                ))}
              </div>
            </M3eCard>
          </div>
        </div>

      </div>
    </Layout>
  );
};

export default VPNAccess;
