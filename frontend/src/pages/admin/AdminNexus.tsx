import { useState, useEffect } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import { InlineLoading } from '@/components/Loading';
import { Card, CardContent, CardHeader, CardTitle, Button, Input, Badge } from '@/components/M3eCompat';
import {
    Server, DollarSign, Activity, Calculator, Trash2, RefreshCw,
    Cloud, Cpu, HardDrive, Network, Clock, TrendingUp,
    Settings, Zap, CheckCircle, XCircle, BarChart3,
    Download, Calendar, ChevronRight, ChevronDown, Layers, Globe, MonitorDot, Shield, Users
} from '@/components/MaterialIcons';
import { motion } from 'framer-motion';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Cell } from 'recharts';
import BillingTab from './BillingTab';

const AdminNexus = () => {
    const [stats, setStats] = useState({ active_sessions: 0, total_pods: 0, total_sessions_today: 0, estimated_cost_today: 0 });
    const [sessions, setSessions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('overview');
    const [history, setHistory] = useState({ sessions: [], summary: { total_sessions: 0, total_cost: 0, total_hours: 0, unique_users: 0 }, daily_breakdown: [] });

    // K3s and VPN state
    const [vpnStatus, setVpnStatus] = useState({ total_users: 0, active_connections: 0, server_ip: '10.8.0.1' });
    const [clusterHealth, setClusterHealth] = useState({ status: 'healthy', nodes_ready: 0, nodes_total: 0, pod_capacity: 0 });
    
    // Detailed lists state
    const [vpnUsers, setVpnUsers] = useState<any[]>([]);
    const [vpnConnections, setVpnConnections] = useState<any[]>([]);
    const [clusterNodes, setClusterNodes] = useState<any[]>([]);
    const [showVpnUsers, setShowVpnUsers] = useState(false);
    const [showVpnConnections, setShowVpnConnections] = useState(false);
    const [showClusterNodes, setShowClusterNodes] = useState(false);
    const [loadingDetails, setLoadingDetails] = useState<string | null>(null);
    const [savingConfig, setSavingConfig] = useState(false);
    const [nexusConfig, setNexusConfig] = useState({
        max_global_sessions: 250,
        default_ttl_minutes: 60,
        max_sessions_per_user: 3,
        default_cpu_limit: '500m',
        default_memory_limit: '512Mi',
        spawns_paused: false,
    });

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [statsRes, sessionsRes, historyRes, vpnRes, clusterRes, configRes] = await Promise.all([
                axios.get(`${API}/admin/nexus/stats`).catch(() => ({ data: { active_sessions: 0, total_pods: 0, total_sessions_today: 0, estimated_cost_today: 0 } })),
                axios.get(`${API}/admin/nexus/sessions`).catch(() => ({ data: { sessions: [] } })),
                axios.get(`${API}/admin/nexus/session-report`).catch(() => ({ data: { sessions: [], summary: {} } })),
                axios.get(`${API}/admin/nexus/vpn/status`).catch(() => ({ data: { total_users: 0, active_connections: 0, server_ip: '10.8.0.1' } })),
                axios.get(`${API}/admin/nexus/cluster/health`).catch(() => ({ data: { status: 'unknown', nodes_ready: 0, nodes_total: 0, pod_capacity: 0 } })),
                axios.get(`${API}/admin/nexus/config`).catch(() => ({ data: null }))
            ]);
            setStats(statsRes.data);
            setSessions(sessionsRes.data.sessions || []);
            // Engine telemetry is the accurate record. The legacy
            // nexus_usage table missed sessions and invented durations for
            // rows whose pod expired without the web app seeing it.
            {
                const report = historyRes.data || {};
                const rows = (report.sessions || []).map((r: any) => ({
                    session_id: r.session_id,
                    username: r.username || r.user_id || 'Unknown',
                    email: r.email || r.session_type || '',
                    challenge_id: null,
                    started_at: r.started_at,
                    ended_at: r.last_event_at,
                    status: r.status,
                    duration_mins: r.duration_mins,
                    cost: 0,
                }));
                const totalMinutes = rows.reduce((s: number, r: any) => s + (r.duration_mins || 0), 0);
                setHistory({
                    sessions: rows,
                    summary: {
                        total_sessions: rows.length,
                        total_cost: 0,
                        total_hours: Math.round((totalMinutes / 60) * 10) / 10,
                        unique_users: new Set(rows.map((r: any) => r.username)).size,
                    },
                    daily_breakdown: [],
                } as any);
            }
            setVpnStatus(vpnRes.data);
            setClusterHealth(clusterRes.data);
            if (configRes.data?.session) {
                setNexusConfig({
                    max_global_sessions: configRes.data.session.max_global_sessions ?? 250,
                    default_ttl_minutes: configRes.data.session.default_ttl_minutes ?? 60,
                    max_sessions_per_user: configRes.data.session.max_sessions_per_user ?? 3,
                    default_cpu_limit: configRes.data.challenge?.default_cpu_limit ?? '500m',
                    default_memory_limit: configRes.data.challenge?.default_memory_limit ?? '512Mi',
                    spawns_paused: Boolean(configRes.data.session.spawns_paused),
                });
            }
        } catch (error) {
            console.error('Failed to fetch Nexus data:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSaveConfig = async () => {
        setSavingConfig(true);
        try {
            await axios.put(`${API}/admin/nexus/config`, nexusConfig);
            toast.success('Runtime limits saved');
        } catch (error: any) {
            toast.error(error.response?.data?.detail || 'Failed to save runtime limits');
        } finally {
            setSavingConfig(false);
        }
    };

    const fetchVpnUsers = async () => {
        setLoadingDetails('vpn-users');
        try {
            const res = await axios.get(`${API}/admin/nexus/vpn/users`);
            setVpnUsers(res.data.users || []);
            setShowVpnUsers(true);
        } catch (error) {
            console.error('Failed to fetch VPN users:', error);
            toast.error('Failed to fetch VPN users');
        } finally {
            setLoadingDetails(null);
        }
    };

    const fetchVpnConnections = async () => {
        setLoadingDetails('vpn-connections');
        try {
            const res = await axios.get(`${API}/admin/nexus/vpn/connections`);
            setVpnConnections(res.data.connections || []);
            setShowVpnConnections(true);
        } catch (error) {
            console.error('Failed to fetch VPN connections:', error);
            toast.error('Failed to fetch VPN connections');
        } finally {
            setLoadingDetails(null);
        }
    };

    const fetchClusterNodes = async () => {
        setLoadingDetails('cluster-nodes');
        try {
            const res = await axios.get(`${API}/admin/nexus/cluster/nodes`);
            setClusterNodes(res.data.nodes || []);
            setShowClusterNodes(true);
        } catch (error) {
            console.error('Failed to fetch cluster nodes:', error);
            toast.error('Failed to fetch cluster nodes');
        } finally {
            setLoadingDetails(null);
        }
    };

    const calculatePricing = async () => {
        try {
            const res = await axios.get(`${API}/admin/nexus/pricing`, {
                params: { hours, concurrent_users: concurrent }
            });
            setPricing(res.data);
        } catch (error) {
            toast.error('Failed to calculate pricing');
        }
    };

    const terminateSession = async (sessionId) => {
        if (!confirm('Terminate this session?')) return;
        try {
            await axios.delete(`${API}/admin/nexus/sessions/${sessionId}`);
            toast.success('Session terminated');
            fetchData();
        } catch (error) {
            toast.error('Failed to terminate session');
        }
    };

    const terminateAllSessions = async () => {
        if (!confirm('Terminate ALL active sessions? This will affect all users.')) return;
        try {
            for (const session of sessions) {
                await axios.delete(`${API}/admin/nexus/sessions/${session.session_id}`);
            }
            toast.success('All sessions terminated');
            fetchData();
        } catch (error) {
            toast.error('Failed to terminate sessions');
        }
    };

    const cleanupOrphans = async () => {
        const orphanedSessions = sessions.filter((s: any) => s.is_orphaned);
        if (orphanedSessions.length === 0) {
            toast.error('No orphaned sessions to clean up');
            return;
        }
        if (!confirm(`Clean up ${orphanedSessions.length} orphaned session(s)? This removes stale database records.`)) return;
        try {
            for (const session of orphanedSessions) {
                await axios.delete(`${API}/admin/nexus/sessions/${session.session_id}`);
            }
            toast.success(`Cleaned up ${orphanedSessions.length} orphaned session(s)`);
            fetchData();
        } catch (error) {
            toast.error('Failed to clean up orphaned sessions');
        }
    };

    const orphanCount = sessions.filter((s: any) => s.is_orphaned).length;
    const totalBillingCost = history.summary?.total_cost || 0;
    const totalSessions = history.summary?.total_sessions || 0;
    const maxCost = Math.max(...(history.daily_breakdown || []).map(d => d.cost), 0.01);


    const exportToCSV = () => {
        if (!history.sessions || history.sessions.length === 0) {
            toast.error('No history data to export');
            return;
        }

        const headers = ['User', 'Email', 'Session ID', 'Challenge ID', 'Started At', 'Ended At', 'Duration (mins)', 'Status', 'Cost (USD)'];
        const csvRows = [
            headers.join(','),
            ...history.sessions.map(session => [
                `"${session.username || 'Unknown'}"`,
                `"${session.email || 'N/A'}"`,
                `"${session.session_id}"`,
                `"${session.challenge_id}"`,
                `"${session.started_at ? new Date(session.started_at).toLocaleString() : 'N/A'}"`,
                `"${session.ended_at ? new Date(session.ended_at).toLocaleString() : 'N/A'}"`,
                session.duration_mins || 0,
                `"${session.status}"`,
                session.cost || 0
            ].join(','))
        ];

        const csvString = csvRows.join('\n');
        const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `nexus_history_${new Date().toISOString().split('T')[0]}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Data exported to CSV');
    };

    const tabs = [
        { id: 'overview', label: 'Overview', icon: BarChart3 },
        { id: 'sessions', label: 'Sessions', icon: Server },
        { id: 'vpn', label: 'VPN & Network', icon: Shield },
        { id: 'history', label: 'History', icon: Clock },
        { id: 'billing', label: 'Billing', icon: DollarSign },
        { id: 'settings', label: 'Settings', icon: Settings },
    ];

    return (
        <div className="m3e-form-fields space-y-8">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-[var(--m3e-on-surface)] flex items-center gap-3">
                        <Cloud className="w-8 h-8 text-blue-500" />
                        Nexus Engine v3
                    </h1>
                    <p className="text-[var(--m3e-on-surface-variant)] mt-1">K3s cluster orchestration & WireGuard VPN management</p>
                </div>
                <div className="flex gap-3">
                    <Button onClick={fetchData} disabled={loading} variant="outline" size="sm">
                        {loading ? <InlineLoading className="mr-2" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                        Refresh
                    </Button>
                    <Button variant="outline" size="sm" onClick={exportToCSV}>
                        <Download className="w-4 h-4 mr-2" />
                        Export Data
                    </Button>
                </div>
            </div>

            {/* Custom Tabs */}
            <div className="flex gap-2 p-1 bg-[var(--app-surface-2)] rounded-lg w-fit">
                {tabs.map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-full transition-colors ${activeTab === tab.id
                            ? 'bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)] ring-1 ring-[var(--m3e-primary)]'
                            : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                            }`}
                    >
                        <tab.icon className="w-4 h-4" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Overview Tab */}
            {activeTab === 'overview' && (
                <div className="space-y-6">
                    {/* Stats Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                            <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                                <CardContent className="pt-6">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Active Sessions</p>
                                            <p className="text-3xl font-bold text-[var(--m3e-on-surface)] mt-1">{stats.active_sessions}</p>
                                        </div>
                                        <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center">
                                            <Activity className="w-6 h-6 text-emerald-600" />
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>

                        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                            <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                                <CardContent className="pt-6">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Running Pods</p>
                                            <p className="text-3xl font-bold text-[var(--m3e-on-surface)] mt-1">{stats.total_pods}</p>
                                        </div>
                                        <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
                                            <Server className="w-6 h-6 text-blue-600" />
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>

                        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
                            <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] cursor-pointer hover:shadow-lg transition-shadow" onClick={() => {
                                if (!showVpnUsers) {
                                    fetchVpnUsers();
                                } else {
                                    setShowVpnUsers(false);
                                }
                            }}>
                                <CardContent className="pt-6">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">VPN Users</p>
                                            <p className="text-3xl font-bold text-[var(--m3e-on-surface)] mt-1">{vpnStatus.total_users}</p>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <div className="w-12 h-12 bg-teal-100 rounded-xl flex items-center justify-center">
                                                <Shield className="w-6 h-6 text-teal-600" />
                                            </div>
                                            {showVpnUsers ? <ChevronDown className="w-4 h-4 text-[var(--m3e-on-surface-variant)]" /> : <ChevronRight className="w-4 h-4 text-[var(--m3e-on-surface-variant)]" />}
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>

                        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
                            <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                                <CardContent className="pt-6">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Monthly Cost</p>
                                            <p className="text-3xl font-bold text-[var(--m3e-on-surface)] mt-1">$44.00</p>
                                        </div>
                                        <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center">
                                            <TrendingUp className="w-6 h-6 text-emerald-600" />
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>
                    </div>

                    {/* Expandable VPN Users Detail */}
                    {showVpnUsers && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                            <Card className="border border-teal-200 bg-teal-50">
                                <CardHeader className="border-b border-teal-200">
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <Users className="w-5 h-5 text-teal-600" />
                                        VPN Users ({vpnUsers.length})
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-6">
                                    {loadingDetails === 'vpn-users' ? (
                                        <div className="flex items-center justify-center h-32">
                                            <InlineLoading size={20} />
                                        </div>
                                    ) : vpnUsers.length > 0 ? (
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="border-b border-teal-200">
                                                        <th className="text-left py-2 px-4 font-semibold text-teal-900">User ID</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-teal-900">VPN IP</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-teal-900">Created</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-teal-900">Allowed Pods</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {vpnUsers.map((user, idx) => (
                                                        <tr key={idx} className="border-b border-teal-100 hover:bg-teal-100/50">
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{user.user_id}</td>
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{user.vpn_ip}</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{new Date(user.created_at).toLocaleDateString()}</td>
                                                            <td className="py-2 px-4"><Badge variant="secondary">{user.allowed_pods}</Badge></td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <p className="text-center text-[var(--m3e-on-surface-variant)] py-8">No VPN users found</p>
                                    )}
                                </CardContent>
                            </Card>
                        </motion.div>
                    )}

                    {/* Expandable VPN Connections Detail */}
                    {showVpnConnections && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                            <Card className="border border-emerald-200 bg-emerald-50">
                                <CardHeader className="border-b border-emerald-200">
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <Activity className="w-5 h-5 text-emerald-600" />
                                        Active VPN Connections ({vpnConnections.length})
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-6">
                                    {loadingDetails === 'vpn-connections' ? (
                                        <div className="flex items-center justify-center h-32">
                                            <InlineLoading size={20} />
                                        </div>
                                    ) : vpnConnections.length > 0 ? (
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="border-b border-emerald-200">
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">User ID</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">VPN IP</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">Endpoint</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">RX/TX</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">Connected</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {vpnConnections.map((conn, idx) => (
                                                        <tr key={idx} className="border-b border-emerald-100 hover:bg-emerald-100/50">
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{conn.user_id}</td>
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{conn.vpn_ip}</td>
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface-variant)]">{conn.endpoint || 'N/A'}</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{(conn.rx_bytes / 1024 / 1024).toFixed(2)}MB / {(conn.tx_bytes / 1024 / 1024).toFixed(2)}MB</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{new Date(conn.connected_since).toLocaleTimeString()}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <p className="text-center text-[var(--m3e-on-surface-variant)] py-8">No active connections</p>
                                    )}
                                </CardContent>
                            </Card>
                        </motion.div>
                    )}

                    {/* Expandable K3s Nodes Detail */}
                    {showClusterNodes && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                            <Card className="border border-blue-200 bg-blue-50">
                                <CardHeader className="border-b border-blue-200">
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <Layers className="w-5 h-5 text-blue-600" />
                                        K3s Cluster Nodes ({clusterNodes.length})
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-6">
                                    {loadingDetails === 'cluster-nodes' ? (
                                        <div className="flex items-center justify-center h-32">
                                            <InlineLoading size={20} />
                                        </div>
                                    ) : clusterNodes.length > 0 ? (
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="border-b border-blue-200">
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Node</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Status</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Version</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">CPU/Memory</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Pod Capacity</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {clusterNodes.map((node, idx) => (
                                                        <tr key={idx} className="border-b border-blue-100 hover:bg-blue-100/50">
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{node.name}</td>
                                                            <td className="py-2 px-4">
                                                                <Badge variant={node.status === 'Ready' ? 'default' : 'destructive'}>
                                                                    {node.status}
                                                                </Badge>
                                                            </td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{node.version}</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{node.cpu} / {node.memory}</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{node.pod_capacity}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <p className="text-center text-[var(--m3e-on-surface-variant)] py-8">No cluster nodes found</p>
                                    )}
                                </CardContent>
                            </Card>
                        </motion.div>
                    )}

                    {/* Session Activity Chart */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] shadow-sm overflow-hidden">
                        <CardHeader className="border-b border-gray-50 bg-[var(--app-surface-1)]">
                            <CardTitle className="flex items-center gap-2 text-sm font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">
                                <Activity className="w-4 h-4 text-purple-500" />
                                Session Activity (Last 7 Days)
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-6">
                            {(history.daily_breakdown || []).length > 0 ? (
                                <div className="h-64 mt-2">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <AreaChart data={history.daily_breakdown.map(d => ({ ...d, shortDate: d.date?.split(' ')[1] || d.date }))}>
                                            <defs>
                                                <linearGradient id="colorSessions" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="#a855f7" stopOpacity={0.3} />
                                                    <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                            <XAxis
                                                dataKey="shortDate"
                                                axisLine={false}
                                                tickLine={false}
                                                tick={{ fontSize: 10, fill: '#94a3b8' }}
                                                dy={10}
                                            />
                                            <YAxis
                                                axisLine={false}
                                                tickLine={false}
                                                tick={{ fontSize: 10, fill: '#94a3b8' }}
                                            />
                                            <Tooltip
                                                contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                                                formatter={(value: any) => [value, 'Sessions']}
                                                labelStyle={{ fontWeight: 'bold', color: '#1e293b' }}
                                            />
                                            <Area
                                                type="monotone"
                                                dataKey="sessions"
                                                stroke="#a855f7"
                                                strokeWidth={2.5}
                                                fillOpacity={1}
                                                fill="url(#colorSessions)"
                                                animationDuration={2000}
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                            ) : (
                                <div className="h-48 flex items-center justify-center">
                                    <div className="text-center">
                                        <BarChart3 className="w-12 h-12 mx-auto mb-3 text-gray-200" />
                                        <p className="text-[var(--m3e-on-surface-variant)] font-medium">No usage data found</p>
                                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">Start some challenge containers to see live analytics</p>
                                    </div>
                                </div>
                            )}

                            {/* Summary Footer */}
                            {(history.daily_breakdown || []).length > 0 && (
                                <div className="mt-6 pt-6 border-t border-[var(--m3e-outline-variant)]/30 grid grid-cols-3 gap-8">
                                    <div>
                                        <p className="text-[10px] text-[var(--m3e-on-surface-variant)] font-bold uppercase tracking-widest">Total Sessions</p>
                                        <p className="text-xl font-bold text-[var(--m3e-on-surface)] mt-1">{history.summary?.total_sessions || 0}</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] text-[var(--m3e-on-surface-variant)] font-bold uppercase tracking-widest">Avg Duration</p>
                                        <p className="text-xl font-bold text-purple-600 mt-1">
                                            {history.summary?.total_sessions > 0 
                                                ? ((history.summary?.total_hours || 0) / history.summary?.total_sessions).toFixed(1) 
                                                : '0.0'}h
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <Button variant="ghost" size="sm" className="text-xs text-purple-600 hover:text-purple-700 hover:bg-purple-50">
                                            View Detailed Logs <ChevronRight className="w-3 h-3 ml-1" />
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* Quick Actions */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] hover:border-[var(--m3e-outline-variant)]/60 transition-colors cursor-pointer">
                            <CardContent className="pt-6">
                                <div className="flex items-center gap-4">
                                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${clusterHealth.status === 'healthy' ? 'bg-green-100' : 'bg-red-100'}`}>
                                        {clusterHealth.status === 'healthy' ? (
                                            <CheckCircle className="w-6 h-6 text-green-600" />
                                        ) : (
                                            <XCircle className="w-6 h-6 text-red-600" />
                                        )}
                                    </div>
                                    <div>
                                        <p className="font-semibold text-[var(--m3e-on-surface)]">K3s Cluster</p>
                                        <p className={`text-sm ${clusterHealth.status === 'healthy' ? 'text-green-600' : 'text-red-600'}`}>
                                            {clusterHealth.nodes_ready}/{clusterHealth.nodes_total} nodes ready
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] hover:border-[var(--m3e-outline-variant)]/60 transition-colors cursor-pointer" onClick={() => setActiveTab('vpn')}>
                            <CardContent className="pt-6">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 bg-teal-100 rounded-xl flex items-center justify-center">
                                        <Shield className="w-6 h-6 text-teal-600" />
                                    </div>
                                    <div>
                                        <p className="font-semibold text-[var(--m3e-on-surface)]">WireGuard VPN</p>
                                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">{vpnStatus.total_users} users configured</p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] hover:border-[var(--m3e-outline-variant)]/60 transition-colors cursor-pointer">
                            <CardContent className="pt-6">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 bg-indigo-100 rounded-xl flex items-center justify-center">
                                        <Zap className="w-6 h-6 text-indigo-600" />
                                    </div>
                                    <div>
                                        <p className="font-semibold text-[var(--m3e-on-surface)]">Nexus Engine</p>
                                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">{window.location.hostname}:8081</p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Active Sessions Preview */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <div className="flex items-center justify-between">
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <Server className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                    Active Sessions
                                </CardTitle>
                                <Button variant="ghost" size="sm" onClick={() => setActiveTab('sessions')}>
                                    View All →
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent>
                            {sessions.length > 0 ? (
                                <div className="space-y-3">
                                    {sessions.slice(0, 5).map((session, idx) => (
                                        <div key={idx} className="flex items-center justify-between p-3 bg-[var(--app-surface-1)] rounded-lg">
                                            <div className="flex items-center gap-3">
                                                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                                                <div>
                                                    <p className="font-mono text-sm text-[var(--m3e-on-surface)]">{session.target_ip || 'Pending...'}</p>
                                                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Session: {session.session_id?.slice(0, 12)}...</p>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                                                    {session.started_at ? new Date(session.started_at).toLocaleTimeString() : 'N/A'}
                                                </p>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="text-red-500 hover:text-red-700 hover:bg-red-50 h-6 px-2"
                                                    onClick={() => terminateSession(session.session_id)}
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-8">
                                    <Server className="w-10 h-10 mx-auto mb-3 text-gray-200" />
                                    <p className="text-[var(--m3e-on-surface-variant)]">No active sessions</p>
                                    <p className="text-sm text-[var(--m3e-on-surface-variant)]">Sessions will appear when users start labs</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* Sessions Tab */}
            {activeTab === 'sessions' && (
                <div className="space-y-6">
                    {/* Session Controls */}
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="text-xl font-semibold text-[var(--m3e-on-surface)]">Active Sessions</h2>
                            {orphanCount > 0 && (
                                <p className="text-sm text-amber-600 mt-0.5">
                                    ⚠️ {orphanCount} orphaned session(s) detected
                                </p>
                            )}
                        </div>
                        <div className="flex gap-3">
                            <Button variant="outline" size="sm" onClick={fetchData}>
                                <RefreshCw className="w-4 h-4 mr-2" />
                                Refresh
                            </Button>
                            {orphanCount > 0 && (
                                <Button variant="outline" size="sm" onClick={cleanupOrphans} className="border-amber-300 text-amber-700 hover:bg-amber-50">
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Clean {orphanCount} Orphan{orphanCount > 1 ? 's' : ''}
                                </Button>
                            )}
                            {sessions.length > 0 && (
                                <Button variant="destructive" size="sm" onClick={terminateAllSessions}>
                                    <XCircle className="w-4 h-4 mr-2" />
                                    Terminate All
                                </Button>
                            )}
                        </div>
                    </div>


                    {sessions.length === 0 ? (
                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                            <CardContent className="py-16 text-center">
                                <Server className="w-16 h-16 mx-auto mb-4 text-gray-200" />
                                <p className="text-[var(--m3e-on-surface-variant)] text-lg">No active sessions</p>
                                <p className="text-[var(--m3e-on-surface-variant)] text-sm mt-1">Sessions will appear here when users start challenge containers</p>
                            </CardContent>
                        </Card>
                    ) : (
                        <div className="grid gap-4">
                            {sessions.map((session: any) => (
                                <Card key={session.session_id} className={`border bg-[var(--m3e-surface)] ${session.is_orphaned ? 'border-amber-300 bg-amber-50' :
                                    session.status === 'running' ? 'border-[var(--m3e-outline-variant)]/40' :
                                        'border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]'
                                    }`}>
                                    <CardContent className="py-4">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-4">
                                                <div className={`w-3 h-3 rounded-full ${session.is_orphaned ? 'bg-amber-500' :
                                                    session.status === 'running' ? 'bg-green-500 animate-pulse' :
                                                        'bg-gray-400'
                                                    }`} />
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <p className="font-mono text-lg font-semibold text-[var(--m3e-on-surface)]">
                                                            {session.target_ip || 'N/A'}
                                                        </p>
                                                        <Badge variant="outline" className="text-[10px] border-teal-200 text-teal-700 bg-teal-50">
                                                            Direct Pod IP
                                                        </Badge>
                                                        {session.is_orphaned && (
                                                            <Badge variant="outline" className="border-amber-300 text-amber-700 bg-amber-50 text-[10px]">
                                                                ⚠️ Orphaned
                                                            </Badge>
                                                        )}
                                                        {!session.in_nexus && session.status === 'running' && !session.is_orphaned && (
                                                            <Badge variant="outline" className="border-[var(--m3e-outline-variant)]/60 text-[var(--m3e-on-surface-variant)] text-[10px]">
                                                                DB Only
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-3 mt-1">
                                                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">
                                                            <span className="text-[var(--m3e-on-surface-variant)]">User:</span> {session.username || 'Unknown'}
                                                        </p>
                                                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">
                                                            <span className="text-[var(--m3e-on-surface-variant)]">Challenge:</span> {session.challenge_title || 'Unknown'}
                                                        </p>
                                                        {/* Exposed Ports */}
                                                        {session.ports && session.ports.length > 0 && (
                                                            <p className="text-sm text-[var(--m3e-on-surface-variant)]">
                                                                <span className="text-[var(--m3e-on-surface-variant)]">Ports:</span>{' '}
                                                                <span className="font-mono text-xs">{session.ports.join(', ')}</span>
                                                            </p>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-[var(--m3e-on-surface-variant)] font-mono mt-1">
                                                        {session.session_id}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-6">
                                                <div className="text-right">
                                                    <Badge variant="outline" className={
                                                        session.status === 'running' ? 'border-green-200 text-green-700 bg-green-50' :
                                                            session.status === 'terminated' ? 'border-red-200 text-red-700 bg-red-50' :
                                                                session.status === 'expired' ? 'border-amber-200 text-amber-700 bg-amber-50' :
                                                                    'border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)] bg-[var(--app-surface-1)]'
                                                    }>
                                                        {session.status || 'unknown'}
                                                    </Badge>
                                                    <p className="text-xs text-[var(--m3e-on-surface-variant)] mt-1">
                                                        Started: {session.started_at ? new Date(session.started_at).toLocaleString() : 'N/A'}
                                                    </p>
                                                    {session.estimated_cost > 0 && (
                                                        <p className="text-xs text-emerald-600 mt-0.5">
                                                            ${session.estimated_cost.toFixed(4)}
                                                        </p>
                                                    )}
                                                </div>
                                                <Button
                                                    variant="destructive"
                                                    size="sm"
                                                    onClick={() => terminateSession(session.session_id)}
                                                    title={session.is_orphaned ? 'Clean up orphaned record' : 'Terminate session'}
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>

                    )}
                </div>
            )}

            {/* VPN & Network Tab */}
            {activeTab === 'vpn' && (
                <div className="space-y-6">
                    {/* VPN Status */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Shield className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                WireGuard VPN Status
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="p-4 bg-teal-50 rounded-lg border border-teal-200">
                                    <div className="flex items-center gap-3 mb-2">
                                        <div className="w-3 h-3 bg-teal-500 rounded-full animate-pulse"></div>
                                        <h4 className="font-semibold text-[var(--m3e-on-surface)]">VPN Server</h4>
                                    </div>
                                    <p className="text-sm text-[var(--m3e-on-surface-variant)] mb-1">Network: <span className="font-mono">{vpnStatus.server_ip}/24</span></p>
                                    <p className="text-sm text-[var(--m3e-on-surface-variant)]">Protocol: <span className="font-mono">WireGuard UDP/51820</span></p>
                                </div>
                                <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 cursor-pointer hover:shadow-md transition-shadow" onClick={() => {
                                    if (!showVpnUsers) {
                                        fetchVpnUsers();
                                    } else {
                                        setShowVpnUsers(false);
                                    }
                                }}>
                                    <div className="flex items-center gap-3 mb-2">
                                        <Users className="w-5 h-5 text-blue-600" />
                                        <h4 className="font-semibold text-[var(--m3e-on-surface)]">Total Users</h4>
                                    </div>
                                    <p className="text-3xl font-bold text-blue-600">{vpnStatus.total_users}</p>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)] mt-1">Configured VPN clients</p>
                                    <p className="text-xs text-blue-600 font-medium mt-2">Click to view list →</p>
                                </div>
                                <div className="p-4 bg-emerald-50 rounded-lg border border-emerald-200 cursor-pointer hover:shadow-md transition-shadow" onClick={() => {
                                    if (!showVpnConnections) {
                                        fetchVpnConnections();
                                    } else {
                                        setShowVpnConnections(false);
                                    }
                                }}>
                                    <div className="flex items-center gap-3 mb-2">
                                        <Activity className="w-5 h-5 text-emerald-600" />
                                        <h4 className="font-semibold text-[var(--m3e-on-surface)]">Active Connections</h4>
                                    </div>
                                    <p className="text-3xl font-bold text-emerald-600">{vpnStatus.active_connections}</p>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)] mt-1">Currently connected</p>
                                    <p className="text-xs text-emerald-600 font-medium mt-2">Click to view details →</p>
                                </div>
                            </div>
                            <div className="mt-4 p-4 bg-[var(--app-surface-1)] rounded-lg">
                                <h4 className="font-semibold text-sm text-[var(--m3e-on-surface)] mb-2">Architecture</h4>
                                <p className="text-sm text-[var(--m3e-on-surface-variant)]">
                                    • Students download VPN config once from <span className="font-mono text-xs bg-[var(--m3e-surface)] px-1 rounded">/access</span> page<br/>
                                    • Direct access to pod IPs via VPN (<span className="font-mono text-xs">10.42.0.0/16</span>)<br/>
                                    • ipset-based multi-tenant isolation with O(1) lookups<br/>
                                    • TryHackMe-style standalone VPN model (user-scoped, not session-scoped)
                                </p>
                            </div>
                        </CardContent>
                    </Card>

                    {/* K3s Cluster Health */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Server className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                K3s Cluster Health
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className={`p-4 rounded-lg border ${clusterHealth.status === 'healthy' ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                                    <div className="flex items-center gap-3 mb-2">
                                        <div className={`w-3 h-3 rounded-full ${clusterHealth.status === 'healthy' ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
                                        <h4 className="font-semibold text-[var(--m3e-on-surface)]">Cluster Status</h4>
                                    </div>
                                    <p className={`text-2xl font-bold ${clusterHealth.status === 'healthy' ? 'text-green-600' : 'text-red-600'}`}>
                                        {clusterHealth.status === 'healthy' ? 'Healthy' : 'Degraded'}
                                    </p>
                                </div>
                                <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 cursor-pointer hover:shadow-md transition-shadow" onClick={() => {
                                    if (!showClusterNodes) {
                                        fetchClusterNodes();
                                    } else {
                                        setShowClusterNodes(false);
                                    }
                                }}>
                                    <div className="flex items-center gap-3 mb-2">
                                        <Layers className="w-5 h-5 text-blue-600" />
                                        <h4 className="font-semibold text-[var(--m3e-on-surface)]">Nodes Ready</h4>
                                    </div>
                                    <p className="text-2xl font-bold text-blue-600">
                                        {clusterHealth.nodes_ready}/{clusterHealth.nodes_total}
                                    </p>
                                    <p className="text-xs text-blue-600 font-medium mt-2">Click to view nodes →</p>
                                </div>
                                <div className="p-4 bg-indigo-50 rounded-lg border border-indigo-200">
                                    <div className="flex items-center gap-3 mb-2">
                                        <Cpu className="w-5 h-5 text-indigo-600" />
                                        <h4 className="font-semibold text-[var(--m3e-on-surface)]">Pod Capacity</h4>
                                    </div>
                                    <p className="text-2xl font-bold text-indigo-600">{clusterHealth.pod_capacity}</p>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)] mt-1">Max concurrent pods</p>
                                </div>
                            </div>
                            <div className="mt-4 p-4 bg-[var(--app-surface-1)] rounded-lg">
                                <h4 className="font-semibold text-sm text-[var(--m3e-on-surface)] mb-2">Infrastructure Details</h4>
                                <p className="text-sm text-[var(--m3e-on-surface-variant)]">
                                    • Bare Metal: Hetzner AX41-NVMe (65.109.20.25) - 6 cores, 64GB RAM<br/>
                                    • Pod Network: <span className="font-mono text-xs bg-[var(--m3e-surface)] px-1 rounded">10.42.0.0/16</span> via CNI bridge<br/>
                                    • Isolation: iptables + ipset per user (direct pod IP access over VPN)<br/>
                                    • Cost: €38.83/month (bare metal) + €5.16/month (VPS) = <span className="font-semibold">$44/month total</span>
                                </p>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Expandable VPN Connections in Infrastructure */}
                    {showVpnConnections && activeTab === 'infrastructure' && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                            <Card className="border border-emerald-200 bg-emerald-50">
                                <CardHeader className="border-b border-emerald-200">
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <Activity className="w-5 h-5 text-emerald-600" />
                                        Active VPN Connections ({vpnConnections.length})
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-6">
                                    {loadingDetails === 'vpn-connections' ? (
                                        <div className="flex items-center justify-center h-32">
                                            <InlineLoading size={20} />
                                        </div>
                                    ) : vpnConnections.length > 0 ? (
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="border-b border-emerald-200">
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">User ID</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">VPN IP</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">Endpoint</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">RX/TX</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-emerald-900">Connected</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {vpnConnections.map((conn, idx) => (
                                                        <tr key={idx} className="border-b border-emerald-100 hover:bg-emerald-100/50">
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{conn.user_id}</td>
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{conn.vpn_ip}</td>
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface-variant)]">{conn.endpoint || 'N/A'}</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{(conn.rx_bytes / 1024 / 1024).toFixed(2)}MB / {(conn.tx_bytes / 1024 / 1024).toFixed(2)}MB</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{new Date(conn.connected_since).toLocaleTimeString()}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <p className="text-center text-[var(--m3e-on-surface-variant)] py-8">No active connections</p>
                                    )}
                                </CardContent>
                            </Card>
                        </motion.div>
                    )}

                    {/* Expandable K3s Nodes in Infrastructure */}
                    {showClusterNodes && activeTab === 'infrastructure' && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                            <Card className="border border-blue-200 bg-blue-50">
                                <CardHeader className="border-b border-blue-200">
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <Layers className="w-5 h-5 text-blue-600" />
                                        K3s Cluster Nodes ({clusterNodes.length})
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-6">
                                    {loadingDetails === 'cluster-nodes' ? (
                                        <div className="flex items-center justify-center h-32">
                                            <InlineLoading size={20} />
                                        </div>
                                    ) : clusterNodes.length > 0 ? (
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="border-b border-blue-200">
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Node</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Status</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Version</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">CPU/Memory</th>
                                                        <th className="text-left py-2 px-4 font-semibold text-blue-900">Pod Capacity</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {clusterNodes.map((node, idx) => (
                                                        <tr key={idx} className="border-b border-blue-100 hover:bg-blue-100/50">
                                                            <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface)]">{node.name}</td>
                                                            <td className="py-2 px-4">
                                                                <Badge variant={node.status === 'Ready' ? 'default' : 'destructive'}>
                                                                    {node.status}
                                                                </Badge>
                                                            </td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{node.version}</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{node.cpu} / {node.memory}</td>
                                                            <td className="py-2 px-4 text-xs text-[var(--m3e-on-surface-variant)]">{node.pod_capacity}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <p className="text-center text-[var(--m3e-on-surface-variant)] py-8">No cluster nodes found</p>
                                    )}
                                </CardContent>
                            </Card>
                        </motion.div>
                    )}

                    {/* Network Routing Info */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Network className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                Network Routing
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="space-y-3">
                                <div className="flex items-center gap-4 p-3 bg-[var(--app-surface-1)] rounded-lg">
                                    <div className="font-mono text-sm bg-[var(--m3e-surface)] px-3 py-1.5 rounded border border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)]">
                                        10.8.0.0/24
                                    </div>
                                    <div className="text-[var(--m3e-on-surface-variant)]">→</div>
                                    <div className="font-mono text-sm bg-[var(--m3e-surface)] px-3 py-1.5 rounded border border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)]">
                                        WireGuard VPN
                                    </div>
                                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">(Student VPN clients)</span>
                                </div>
                                <div className="flex items-center gap-4 p-3 bg-[var(--app-surface-1)] rounded-lg">
                                    <div className="font-mono text-sm bg-[var(--m3e-surface)] px-3 py-1.5 rounded border border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)]">
                                        10.42.0.0/16
                                    </div>
                                    <div className="text-[var(--m3e-on-surface-variant)]">→</div>
                                    <div className="font-mono text-sm bg-[var(--m3e-surface)] px-3 py-1.5 rounded border border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)]">
                                        K3s Pod Network
                                    </div>
                                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">(Challenge containers)</span>
                                </div>
                                <div className="flex items-center gap-4 p-3 bg-[var(--app-surface-1)] rounded-lg">
                                    <div className="font-mono text-sm bg-[var(--m3e-surface)] px-3 py-1.5 rounded border border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)]">
                                        cni0 bridge
                                    </div>
                                    <div className="text-[var(--m3e-on-surface-variant)]">→</div>
                                    <div className="font-mono text-sm bg-[var(--m3e-surface)] px-3 py-1.5 rounded border border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)]">
                                        iptables + ipset
                                    </div>
                                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">(Per-user isolation)</span>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* History Tab - Session Logs */}
            {activeTab === 'history' && (
                <div className="space-y-6">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                            <CardContent className="pt-6">
                                <div className="text-center">
                                    <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Total Sessions</p>
                                    <p className="text-2xl font-bold text-[var(--m3e-on-surface)] mt-1">{history.summary?.total_sessions || 0}</p>
                                </div>
                            </CardContent>
                        </Card>
                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                            <CardContent className="pt-6">
                                <div className="text-center">
                                    <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Total Cost</p>
                                    <p className="text-2xl font-bold text-emerald-600 mt-1">${(history.summary?.total_cost || 0).toFixed(4)}</p>
                                </div>
                            </CardContent>
                        </Card>
                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                            <CardContent className="pt-6">
                                <div className="text-center">
                                    <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Total Hours</p>
                                    <p className="text-2xl font-bold text-blue-600 mt-1">{(history.summary?.total_hours || 0).toFixed(1)}h</p>
                                </div>
                            </CardContent>
                        </Card>
                        <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                            <CardContent className="pt-6">
                                <div className="text-center">
                                    <p className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Unique Users</p>
                                    <p className="text-2xl font-bold text-purple-600 mt-1">{history.summary?.unique_users || 0}</p>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Session Logs Table */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Clock className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                Session Logs
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-[var(--m3e-outline-variant)]/40">
                                            <th className="text-left py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">User</th>
                                            <th className="text-left py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Session ID</th>
                                            <th className="text-left py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Started</th>
                                            <th className="text-left py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Duration</th>
                                            <th className="text-left py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Status</th>
                                            <th className="text-right py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Cost</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(history.sessions || []).map((session: any, idx: number) => (
                                            <tr key={idx} className="border-b border-[var(--m3e-outline-variant)]/30 hover:bg-[var(--app-surface-1)]">
                                                <td className="py-3 px-4">
                                                    <div>
                                                        <p className="font-medium text-[var(--m3e-on-surface)]">{session.username}</p>
                                                        <p className="text-xs text-[var(--m3e-on-surface-variant)]">{session.email}</p>
                                                    </div>
                                                </td>
                                                <td className="py-3 px-4">
                                                    <code className="text-xs bg-[var(--app-surface-2)] px-2 py-1 rounded">{session.session_id?.substring(0, 12)}...</code>
                                                </td>
                                                <td className="py-3 px-4 text-[var(--m3e-on-surface-variant)]">
                                                    {session.started_at ? new Date(session.started_at).toLocaleString() : 'N/A'}
                                                </td>
                                                <td className="py-3 px-4 text-[var(--m3e-on-surface-variant)]">
                                                    {session.duration_mins ? `${session.duration_mins} min` : 'N/A'}
                                                </td>
                                                <td className="py-3 px-4">
                                                    <Badge
                                                        variant="outline"
                                                        className={
                                                            session.status === 'running' ? 'border-green-200 text-green-700 bg-green-50' :
                                                                session.status === 'stopped' ? 'border-blue-200 text-blue-700 bg-blue-50' :
                                                                    session.status === 'expired' ? 'border-amber-200 text-amber-700 bg-amber-50' :
                                                                        session.status === 'terminated' ? 'border-red-200 text-red-700 bg-red-50' :
                                                                            session.status === 'completed' ? 'border-purple-200 text-purple-700 bg-purple-50' :
                                                                                'border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)] bg-[var(--app-surface-1)]'
                                                        }
                                                    >
                                                        {session.status}
                                                    </Badge>
                                                </td>
                                                <td className="py-3 px-4 text-right font-medium text-[var(--m3e-on-surface)]">
                                                    ${session.cost?.toFixed(4) || '0.0000'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {(!history.sessions || history.sessions.length === 0) && (
                                    <div className="text-center py-8 text-[var(--m3e-on-surface-variant)]">
                                        No session history yet
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    {/* Daily Breakdown Table */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Calendar className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                Daily Breakdown (Last 7 Days)
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-[var(--m3e-outline-variant)]/40">
                                            <th className="text-left py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Date</th>
                                            <th className="text-center py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Sessions</th>
                                            <th className="text-center py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Hours</th>
                                            <th className="text-right py-3 px-4 font-medium text-[var(--m3e-on-surface-variant)]">Cost</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(history.daily_breakdown || []).map((day: any, idx: number) => (
                                            <tr key={idx} className="border-b border-[var(--m3e-outline-variant)]/30 hover:bg-[var(--app-surface-1)]">
                                                <td className="py-3 px-4 font-medium text-[var(--m3e-on-surface)]">{day.date}</td>
                                                <td className="py-3 px-4 text-center text-[var(--m3e-on-surface-variant)]">{day.sessions}</td>
                                                <td className="py-3 px-4 text-center text-[var(--m3e-on-surface-variant)]">{day.hours?.toFixed(1)}h</td>
                                                <td className="py-3 px-4 text-right font-medium text-emerald-600">${day.cost?.toFixed(4)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {(!history.daily_breakdown || history.daily_breakdown.length === 0) && (
                                    <div className="text-center py-8 text-[var(--m3e-on-surface-variant)]">
                                        No data for the last 7 days
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* Billing Tab - BigQuery GCP Cost Tracking */}
            {activeTab === 'billing' && (
                <BillingTab API={API} />
            )}

            {/* Settings Tab */}
            {activeTab === 'settings' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Resource Limits */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Cpu className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                Resource Limits
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div>
                                <label className="text-sm font-medium text-[var(--m3e-on-surface)] mb-2 block">Max Concurrent Sessions</label>
                                <Input
                                    type="number"
                                    value={nexusConfig.max_global_sessions}
                                    onChange={(e) => setNexusConfig({ ...nexusConfig, max_global_sessions: Number(e.target.value) || 0 })}
                                    className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                                />
                            </div>
                            <div>
                                <label className="text-sm font-medium text-[var(--m3e-on-surface)] mb-2 block">Default TTL (minutes)</label>
                                <Input
                                    type="number"
                                    value={nexusConfig.default_ttl_minutes}
                                    onChange={(e) => setNexusConfig({ ...nexusConfig, default_ttl_minutes: Number(e.target.value) || 60 })}
                                    className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                                />
                            </div>
                            <div>
                                <label className="text-sm font-medium text-[var(--m3e-on-surface)] mb-2 block">Max Sessions per User</label>
                                <Input
                                    type="number"
                                    value={nexusConfig.max_sessions_per_user}
                                    onChange={(e) => setNexusConfig({ ...nexusConfig, max_sessions_per_user: Number(e.target.value) || 1 })}
                                    className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                                />
                            </div>
                            <div>
                                <label className="text-sm font-medium text-[var(--m3e-on-surface)] mb-2 block">Default CPU / Memory Limit</label>
                                <div className="grid grid-cols-2 gap-2">
                                    <Input
                                        type="text"
                                        value={nexusConfig.default_cpu_limit}
                                        onChange={(e) => setNexusConfig({ ...nexusConfig, default_cpu_limit: e.target.value })}
                                        className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                                    />
                                    <Input
                                        type="text"
                                        value={nexusConfig.default_memory_limit}
                                        onChange={(e) => setNexusConfig({ ...nexusConfig, default_memory_limit: e.target.value })}
                                        className="bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40"
                                    />
                                </div>
                            </div>
                            <Button
                                onClick={handleSaveConfig}
                                disabled={savingConfig}
                                className="w-full bg-zinc-900 hover:bg-black text-white"
                            >
                                {savingConfig ? 'Saving...' : 'Save Settings'}
                            </Button>
                        </CardContent>
                    </Card>

                    {/* Infrastructure */}
                    <Card className="border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Cloud className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                                Infrastructure
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="p-4 bg-[var(--app-surface-1)] rounded-lg">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-sm text-[var(--m3e-on-surface-variant)]">Architecture</span>
                                    <Badge variant="outline" className="border-teal-200 text-teal-700 bg-teal-50">
                                        K3s + VPN
                                    </Badge>
                                </div>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-sm text-[var(--m3e-on-surface-variant)]">Cluster Type</span>
                                    <span className="font-medium">K3s Bare Metal</span>
                                </div>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-sm text-[var(--m3e-on-surface-variant)]">Nodes Ready</span>
                                    <span className="font-medium">{clusterHealth.nodes_ready}/{clusterHealth.nodes_total}</span>
                                </div>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-sm text-[var(--m3e-on-surface-variant)]">VPN Server</span>
                                    <span className="font-mono text-xs">{vpnStatus.server_ip}:51820</span>
                                </div>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-sm text-[var(--m3e-on-surface-variant)]">Nexus Engine</span>
                                    <Badge variant="outline" className="bg-green-100 text-green-700 border-green-200">Online</Badge>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-sm text-[var(--m3e-on-surface-variant)]">API Endpoint</span>
                                    <span className="font-mono text-xs">{window.location.hostname}:8081</span>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <Button variant="outline" className="w-full">
                                    <RefreshCw className="w-4 h-4 mr-2" />
                                    Sync Challenges
                                </Button>
                                <Button variant="outline" className="w-full">
                                    <Activity className="w-4 h-4 mr-2" />
                                    View Logs
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}
        </div>
    );
};

export default AdminNexus;
