import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import { InlineLoading } from '@/components/Loading';
import { M3eButton } from '@m3e/react/button';
import Icon from '@/components/Icon';
import { M3eSwitch } from '@m3e/react/switch';
import {
    ServerCog, Gauge, Boxes, Network, HardDrive, ShieldCheck,
    RefreshCw, Save, Play, AlertTriangle, Pause, Clock, Download, Users,
} from '@/components/MaterialIcons';

// Local M3E-styled primitives: this page's layout uses cards everywhere and
// M3E has no card-with-header API matching it, so the shells are kept while
// the visual language comes from M3E surface tokens.
const Card = ({ className = '', children, ...props }: any) => (
    <div className={`rounded-2xl bg-[var(--app-surface-1)] ${className}`} {...props}>
        {children}
    </div>
);
const CardHeader = ({ className = '', children }: any) => (
    <div className={`flex flex-col gap-1 p-5 ${className}`}>{children}</div>
);
const CardTitle = ({ className = '', children }: any) => (
    <h3 className={`text-base font-semibold text-[var(--m3e-on-surface)] ${className}`}>{children}</h3>
);
const CardDescription = ({ className = '', children }: any) => (
    <p className={`text-xs text-[var(--m3e-on-surface-variant)] ${className}`}>{children}</p>
);
const CardContent = ({ className = '', children }: any) => (
    <div className={`p-5 pt-0 ${className}`}>{children}</div>
);
const Button = ({ variant = 'default', children, ...props }: any) => (
    <M3eButton
        variant={variant === 'outline' ? 'outlined' : variant === 'ghost' || variant === 'text' ? 'text' : 'filled'}
        {...props}
    >
        {children}
    </M3eButton>
);
const Input = (props: any) => <input {...props} />;
// m3e-badge has no tone API; the existing semantic colors are kept on a
// token-based shell so Ready/NotReady stay distinguishable.
const Badge = ({ className = '', children, ...props }: any) => (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${className}`} {...props}>
        {children}
    </span>
);

// Shapes match the nexus-engine admin API
// (nexus-engine/internal/api/{admin,cluster}.go).

type EngineConfig = {
    mode: string;
    k3s_namespace: string;
    reconciler: { reconcile_interval: string; max_workers: number };
    session: {
        default_ttl_minutes: number;
        max_sessions_per_user: number;
        max_global_sessions: number;
        spawns_paused: boolean;
    };
    challenge: { default_cpu_limit: string; default_memory_limit: string };
    env: { image: string; ttl_minutes: number; artifact_root: string };
};

type ConfigDraft = {
    max_global_sessions: number;
    max_sessions_per_user: number;
    default_ttl_minutes: number;
    default_cpu_limit: string;
    default_memory_limit: string;
    spawns_paused: boolean;
    env_ttl_minutes: number;
    env_image: string;
};

type Quota = { name: string; hard: Record<string, string>; used: Record<string, string> };
type LimitRange = {
    name: string;
    default_cpu: string;
    default_memory: string;
    default_request_cpu: string;
    default_request_memory: string;
};
type ClusterPod = {
    name: string;
    status: string;
    ready: string;
    restarts: number;
    cpu_usage: string;
    memory_usage: string;
    age_seconds: number;
    error: string;
};
type ClusterNode = {
    name: string;
    status: string;
    cpu_percent: number;
    memory_percent: number;
    pods_ready: number;
    pods_max: number;
};
type NetworkPolicy = { name: string; namespace: string; status: string };

type SessionHistoryRow = {
    session_id: string;
    username: string;
    email: string | null;
    challenge_id: string | null;
    session_type: string | null;
    started_at: string | null;
    ended_at: string | null;
    status: string;
    duration_mins: number;
    cost: number;
    incomplete: boolean;
};

type SessionHistory = {
    sessions: SessionHistoryRow[];
    pagination: { page: number; limit: number; total: number; pages: number };
    summary: {
        total_sessions: number;
        total_hours: number;
        total_cost: number;
        unique_users: number;
        running: number;
        failed: number;
        incomplete: number;
        cost_per_hour: number;
    };
    daily_breakdown: { date: string; sessions: number; hours: number; cost: number }[];
};

const STATUS_TONES: Record<string, string> = {
    running: 'border-green-200 text-green-700 bg-green-50',
    ended: 'border-blue-200 text-blue-700 bg-blue-50',
    failed: 'border-red-200 text-red-700 bg-red-50',
    unknown: 'border-amber-200 text-amber-700 bg-amber-50',
};

const formatAge = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ${minutes % 60}m`;
    return `${Math.floor(hours / 24)}d ${hours % 24}h`;
};

// Kubelet reports fully qualified names; the engine config uses short ones.
const shortImageName = (name: string) =>
    name
        .replace(/^docker\.io\/library\//, '')
        .replace(/^docker\.io\//, '')
        .replace(/^index\.docker\.io\//, '');

const isCompletedPod = (pod: ClusterPod) => pod.status === 'Succeeded' || pod.status === 'Failed';

const errorText = (error: any) =>
    error?.response?.data?.detail || error?.response?.data?.error || error?.message || 'request failed';

const SectionHeader = ({ icon: Icon, title, description, actions }: {
    icon: any;
    title: string;
    description?: string;
    actions?: ReactNode;
}) => (
    <CardHeader className="!flex-row items-start justify-between gap-4 space-y-0">
        <div>
            <CardTitle className="flex items-center gap-2 text-lg">
                <Icon className="w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                {title}
            </CardTitle>
            {description && <CardDescription className="mt-1">{description}</CardDescription>}
        </div>
        {actions}
    </CardHeader>
);

const EmptyRow = ({ colSpan, message }: { colSpan: number; message: string }) => (
    <tr>
        <td colSpan={colSpan} className="py-8 text-center text-sm text-[var(--m3e-on-surface-variant)]">{message}</td>
    </tr>
);

const AdminInfra = () => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);

    const [config, setConfig] = useState<EngineConfig | null>(null);
    const [configDraft, setConfigDraft] = useState<ConfigDraft | null>(null);

    const [namespace, setNamespace] = useState('');
    const [quotas, setQuotas] = useState<Quota[]>([]);
    const [quotaDrafts, setQuotaDrafts] = useState<Record<string, Record<string, string>>>({});
    const [limitRanges, setLimitRanges] = useState<LimitRange[]>([]);
    const [limitDrafts, setLimitDrafts] = useState<Record<string, LimitRange>>({});

    const [pods, setPods] = useState<ClusterPod[]>([]);
    const [nodes, setNodes] = useState<ClusterNode[]>([]);
    const [policies, setPolicies] = useState<NetworkPolicy[]>([]);
    const [availableImages, setAvailableImages] = useState<string[]>([]);
    const [showCompletedPods, setShowCompletedPods] = useState(false);
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const [reconcileResult, setReconcileResult] = useState<string | null>(null);

    const [history, setHistory] = useState<SessionHistory | null>(null);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyPage, setHistoryPage] = useState(1);
    const [historyStatus, setHistoryStatus] = useState('');
    const [orphanCount, setOrphanCount] = useState(0);
    const [cleaningOrphans, setCleaningOrphans] = useState(false);

    const applyConfig = (data: EngineConfig) => {
        setConfig(data);
        setConfigDraft({
            max_global_sessions: data.session.max_global_sessions,
            max_sessions_per_user: data.session.max_sessions_per_user,
            default_ttl_minutes: data.session.default_ttl_minutes,
            default_cpu_limit: data.challenge.default_cpu_limit,
            default_memory_limit: data.challenge.default_memory_limit,
            spawns_paused: Boolean(data.session.spawns_paused),
            env_ttl_minutes: data.env.ttl_minutes,
            env_image: data.env.image,
        });
    };

    const fetchAll = useCallback(async () => {
        setLoading(true);
        const [configRes, quotaRes, podRes, nodeRes, policyRes, imageRes] = await Promise.allSettled([
            axios.get(`${API}/admin/nexus/config`),
            axios.get(`${API}/admin/nexus/cluster/quotas`),
            axios.get(`${API}/admin/nexus/cluster/pods`),
            axios.get(`${API}/admin/nexus/cluster/nodes`),
            axios.get(`${API}/admin/nexus/cluster/network-policies`),
            axios.get(`${API}/admin/nexus/cluster/images`),
        ]);

        if (configRes.status === 'fulfilled') {
            applyConfig(configRes.value.data);
        } else {
            toast.error(`Config: ${errorText(configRes.reason)}`);
        }

        if (quotaRes.status === 'fulfilled') {
            const data = quotaRes.value.data || {};
            const nextQuotas: Quota[] = data.quotas || [];
            const nextLimits: LimitRange[] = data.limit_ranges || [];
            setNamespace(data.namespace || '');
            setQuotas(nextQuotas);
            setQuotaDrafts(Object.fromEntries(nextQuotas.map((q) => [q.name, { ...q.hard }])));
            setLimitRanges(nextLimits);
            setLimitDrafts(Object.fromEntries(nextLimits.map((l) => [l.name, { ...l }])));
        } else {
            toast.error(`Capacity: ${errorText(quotaRes.reason)}`);
        }

        if (podRes.status === 'fulfilled') {
            setPods(podRes.value.data?.pods || []);
        } else {
            toast.error(`Pods: ${errorText(podRes.reason)}`);
        }
        if (nodeRes.status === 'fulfilled') {
            setNodes(nodeRes.value.data?.nodes || []);
        } else {
            toast.error(`Nodes: ${errorText(nodeRes.reason)}`);
        }
        if (policyRes.status === 'fulfilled') {
            setPolicies(policyRes.value.data?.policies || []);
        } else {
            toast.error(`Network policies: ${errorText(policyRes.reason)}`);
        }
        if (imageRes.status === 'fulfilled') {
            const names: string[] = imageRes.value.data?.images || [];
            setAvailableImages([...new Set(names.map(shortImageName))].sort());
        } else {
            toast.error(`Images: ${errorText(imageRes.reason)}`);
        }
        setLastUpdated(new Date());

        setLoading(false);
    }, []);

    // Pods, nodes and policies are live cluster state: poll them so the page
    // never shows a pod that is already gone. Config and quotas are not polled
    // because they hold admin drafts that a background refresh would clobber.
    const refreshDynamic = useCallback(async () => {
        setRefreshing(true);
        const [podRes, nodeRes, policyRes] = await Promise.allSettled([
            axios.get(`${API}/admin/nexus/cluster/pods`),
            axios.get(`${API}/admin/nexus/cluster/nodes`),
            axios.get(`${API}/admin/nexus/cluster/network-policies`),
        ]);
        if (podRes.status === 'fulfilled') setPods(podRes.value.data?.pods || []);
        if (nodeRes.status === 'fulfilled') setNodes(nodeRes.value.data?.nodes || []);
        if (policyRes.status === 'fulfilled') setPolicies(policyRes.value.data?.policies || []);
        setLastUpdated(new Date());
        setRefreshing(false);
    }, []);

    useEffect(() => {
        const timer = setInterval(refreshDynamic, 10000);
        return () => clearInterval(timer);
    }, [refreshDynamic]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const patchDraft = (patch: Partial<ConfigDraft>) => {
        setConfigDraft((draft) => (draft ? { ...draft, ...patch } : draft));
    };

    const saveConfig = async () => {
        if (!config || !configDraft) return;
        const payload: Record<string, unknown> = {};
        if (configDraft.max_global_sessions !== config.session.max_global_sessions)
            payload.max_global_sessions = configDraft.max_global_sessions;
        if (configDraft.max_sessions_per_user !== config.session.max_sessions_per_user)
            payload.max_sessions_per_user = configDraft.max_sessions_per_user;
        if (configDraft.default_ttl_minutes !== config.session.default_ttl_minutes)
            payload.default_ttl_minutes = configDraft.default_ttl_minutes;
        if (configDraft.default_cpu_limit !== config.challenge.default_cpu_limit)
            payload.default_cpu_limit = configDraft.default_cpu_limit;
        if (configDraft.default_memory_limit !== config.challenge.default_memory_limit)
            payload.default_memory_limit = configDraft.default_memory_limit;
        if (configDraft.spawns_paused !== Boolean(config.session.spawns_paused))
            payload.spawns_paused = configDraft.spawns_paused;
        if (configDraft.env_ttl_minutes !== config.env.ttl_minutes)
            payload.env_ttl_minutes = configDraft.env_ttl_minutes;
        if (configDraft.env_image !== config.env.image)
            payload.env_image = configDraft.env_image;

        if (Object.keys(payload).length === 0) {
            toast.message('Nothing changed');
            return;
        }

        setSaving('config');
        try {
            await axios.put(`${API}/admin/nexus/config`, payload);
            toast.success('Runtime config saved');
            const res = await axios.get(`${API}/admin/nexus/config`);
            applyConfig(res.data);
        } catch (error) {
            toast.error(errorText(error));
        } finally {
            setSaving(null);
        }
    };

    const saveQuota = async (name: string) => {
        setSaving(`quota:${name}`);
        try {
            await axios.put(`${API}/admin/nexus/cluster/quotas/${name}`, { hard: quotaDrafts[name] || {} });
            toast.success(`Quota ${name} updated`);
            const res = await axios.get(`${API}/admin/nexus/cluster/quotas`);
            const nextQuotas: Quota[] = res.data?.quotas || [];
            setQuotas(nextQuotas);
            setQuotaDrafts(Object.fromEntries(nextQuotas.map((q) => [q.name, { ...q.hard }])));
        } catch (error) {
            toast.error(errorText(error));
        } finally {
            setSaving(null);
        }
    };

    const saveLimitRange = async (name: string) => {
        const draft = limitDrafts[name];
        if (!draft) return;
        // Empty fields are omitted: the engine parses any value it receives as
        // a quantity and rejects "".
        const payload: Record<string, string> = {};
        for (const field of ['default_cpu', 'default_memory', 'default_request_cpu', 'default_request_memory'] as const) {
            if (draft[field]) payload[field] = draft[field];
        }
        setSaving(`limit:${name}`);
        try {
            await axios.put(`${API}/admin/nexus/cluster/limitrange/${name}`, payload);
            toast.success(`Limit range ${name} updated`);
        } catch (error) {
            toast.error(errorText(error));
        } finally {
            setSaving(null);
        }
    };

    const reconcile = async () => {
        setSaving('reconcile');
        setReconcileResult(null);
        try {
            const res = await axios.post(`${API}/admin/nexus/reconcile`);
            const message = `Reconcile triggered for ${res.data?.sessions ?? 0} session(s) at ${res.data?.timestamp || 'now'}`;
            setReconcileResult(message);
            toast.success(message);
        } catch (error) {
            toast.error(errorText(error));
        } finally {
            setSaving(null);
        }
    };

    const fetchHistory = useCallback(async (page = historyPage, status = historyStatus) => {
        setHistoryLoading(true);
        try {
            const res = await axios.get(`${API}/admin/nexus/session-history`, {
                params: { page, limit: 10, status: status || undefined },
            });
            setHistory(res.data);
        } catch (error) {
            toast.error(`History: ${errorText(error)}`);
        } finally {
            setHistoryLoading(false);
        }
    }, [historyPage, historyStatus]);

    // Orphaned engine sessions (DB rows whose pod no longer exists) used to be
    // cleaned from the Nexus Engine page; that page is gone, so the history
    // card owns the cleanup now.
    const fetchOrphans = useCallback(async () => {
        try {
            const res = await axios.get(`${API}/admin/nexus/sessions`);
            const list = res.data?.sessions || [];
            setOrphanCount(list.filter((s: any) => s.is_orphaned).length);
        } catch {
            setOrphanCount(0);
        }
    }, []);

    const cleanupOrphans = async () => {
        if (!orphanCount) return;
        if (!confirm(`Clean up ${orphanCount} orphaned session(s)? This removes stale database records.`)) return;
        setCleaningOrphans(true);
        try {
            const res = await axios.get(`${API}/admin/nexus/sessions`);
            const orphans = (res.data?.sessions || []).filter((s: any) => s.is_orphaned);
            for (const session of orphans) {
                await axios.delete(`${API}/admin/nexus/sessions/${session.session_id}`);
            }
            toast.success(`Cleaned up ${orphans.length} orphaned session(s)`);
            await fetchOrphans();
            fetchHistory();
        } catch {
            toast.error('Failed to clean up orphaned sessions');
        } finally {
            setCleaningOrphans(false);
        }
    };

    const exportHistory = async () => {
        try {
            const res = await axios.get(`${API}/admin/nexus/session-history/export`, {
                params: { status: historyStatus || undefined },
                responseType: 'blob',
            });
            const url = URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `nexus_session_history_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            toast.success('Session history exported');
        } catch (error) {
            toast.error(`Export: ${errorText(error)}`);
        }
    };

    useEffect(() => {
        fetchHistory();
    }, [fetchHistory]);

    useEffect(() => {
        fetchOrphans();
    }, [fetchOrphans]);

    const spawnsPaused = Boolean(configDraft?.spawns_paused);
    const activePods = pods.filter((pod) => !isCompletedPod(pod));
    const visiblePods = showCompletedPods ? pods : activePods;

    return (
        <div className="m3e-form-fields space-y-8">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-[var(--m3e-on-surface)] flex items-center gap-3">
                        <ServerCog className="w-8 h-8 text-blue-500" />
                        Infrastructure
                    </h1>
                    <p className="text-[var(--m3e-on-surface-variant)] mt-1">
                        Engine runtime limits, cluster capacity and live workloads
                        {config ? ` · ${config.mode} mode` : ''}
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    {lastUpdated && (
                        <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                            updated {lastUpdated.toLocaleTimeString()}
                        </span>
                    )}
                    <Button onClick={fetchAll} disabled={loading} variant="outline" size="sm">
                        {loading ? <InlineLoading className="mr-2" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                        Refresh
                    </Button>
                </div>
            </div>

            {spawnsPaused && (
                <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
                    <Pause className="w-5 h-5" />
                    <p className="text-sm font-medium">Spawns are paused: no new challenge or environment sessions will start.</p>
                </div>
            )}

            {/* Runtime config */}
            <Card className="bg-[var(--app-surface-1)]">
                <SectionHeader
                    icon={Gauge}
                    title="Runtime Config"
                    description="Live engine limits. Only changed fields are sent on save."
                />
                <CardContent className="space-y-6">
                    {configDraft ? (
                        <>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <label className="space-y-1.5 text-sm">
                                    <span className="font-medium text-[var(--m3e-on-surface)]">Max concurrent sessions</span>
                                    <Input
                                        type="number"
                                        min={0}
                                        value={configDraft.max_global_sessions}
                                        onChange={(e) => patchDraft({ max_global_sessions: Number(e.target.value) || 0 })}
                                    />
                                </label>
                                <label className="space-y-1.5 text-sm">
                                    <span className="font-medium text-[var(--m3e-on-surface)]">Max sessions per user</span>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={configDraft.max_sessions_per_user}
                                        onChange={(e) => patchDraft({ max_sessions_per_user: Number(e.target.value) || 1 })}
                                    />
                                </label>
                                <label className="space-y-1.5 text-sm">
                                    <span className="font-medium text-[var(--m3e-on-surface)]">Default TTL (minutes)</span>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={configDraft.default_ttl_minutes}
                                        onChange={(e) => patchDraft({ default_ttl_minutes: Number(e.target.value) || 1 })}
                                    />
                                </label>
                                <label className="space-y-1.5 text-sm">
                                    <span className="font-medium text-[var(--m3e-on-surface)]">Default CPU limit</span>
                                    <Input
                                        value={configDraft.default_cpu_limit}
                                        onChange={(e) => patchDraft({ default_cpu_limit: e.target.value })}
                                    />
                                </label>
                                <label className="space-y-1.5 text-sm">
                                    <span className="font-medium text-[var(--m3e-on-surface)]">Default memory limit</span>
                                    <Input
                                        value={configDraft.default_memory_limit}
                                        onChange={(e) => patchDraft({ default_memory_limit: e.target.value })}
                                    />
                                </label>
                                <label className="space-y-1.5 text-sm">
                                    <span className="font-medium text-[var(--m3e-on-surface)]">Environment TTL (minutes)</span>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={configDraft.env_ttl_minutes}
                                        onChange={(e) => patchDraft({ env_ttl_minutes: Number(e.target.value) || 1 })}
                                    />
                                </label>
                                <label className="space-y-1.5 text-sm md:col-span-2">
                                    <span className="font-medium text-[var(--m3e-on-surface)]">Environment image</span>
                                    <Input
                                        list="env-image-options"
                                        value={configDraft.env_image}
                                        onChange={(e) => patchDraft({ env_image: e.target.value })}
                                        placeholder="nexus-kali-slim:latest"
                                    />
                                    <datalist id="env-image-options">
                                        {availableImages.map((img) => (
                                            <option key={img} value={img} />
                                        ))}
                                    </datalist>
                                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                                        Images present on the cluster nodes. You can still type any reference.
                                    </span>
                                </label>
                                <div className="flex items-center justify-between rounded-lg border border-[var(--m3e-outline-variant)]/40 px-4 py-3">
                                    <div>
                                        <p className="text-sm font-medium text-[var(--m3e-on-surface)]">Pause spawns</p>
                                        <p className="text-xs text-[var(--m3e-on-surface-variant)]">Stops new sessions immediately</p>
                                    </div>
                                    <M3eSwitch
                                        checked={spawnsPaused}
                                        onChange={(e: Event) => patchDraft({ spawns_paused: (e.target as HTMLInputElement).checked })}
                                    />
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--m3e-outline-variant)]/30">
                                <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                                    Reconciler: every {config?.reconciler.reconcile_interval} · {config?.reconciler.max_workers} workers
                                    {config ? ` · namespace ${config.k3s_namespace}` : ''}
                                </p>
                                <M3eButton variant="filled" onClick={saveConfig} disabled={saving === 'config'} className="shrink-0">
                                    <Icon name="save" slot="icon" className="text-[16px]" />
                                    {saving === 'config' ? 'Saving...' : 'Save Config'}
                                </M3eButton>
                            </div>
                        </>
                    ) : (
                        <p className="py-8 text-center text-sm text-[var(--m3e-on-surface-variant)]">Config unavailable</p>
                    )}
                </CardContent>
            </Card>

            {/* Capacity: quotas + limit ranges */}
            <Card className="bg-[var(--app-surface-1)]">
                <SectionHeader
                    icon={HardDrive}
                    title="Cluster Capacity"
                    description={namespace ? `ResourceQuota and LimitRange in namespace ${namespace}` : 'ResourceQuota and LimitRange'}
                    actions={
                        <M3eButton variant="outlined" onClick={reconcile} disabled={saving === 'reconcile'}>
                            <Icon name="refresh" slot="icon" className="text-[16px]" />
                            {saving === 'reconcile' ? 'Triggering...' : 'Reconcile'}
                        </M3eButton>
                    }
                />
                <CardContent className="space-y-8">
                    {reconcileResult && (
                        <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm text-emerald-700">
                            {reconcileResult}
                        </p>
                    )}

                    <div>
                        <h3 className="text-sm font-semibold text-[var(--m3e-on-surface)] uppercase tracking-wide mb-3">Resource Quotas</h3>
                        {quotas.length === 0 ? (
                            <p className="py-6 text-center text-sm text-[var(--m3e-on-surface-variant)]">No quotas in this namespace</p>
                        ) : (
                            <div className="space-y-6">
                                {quotas.map((quota) => (
                                    <div key={quota.name} className="rounded-lg border border-[var(--m3e-outline-variant)]/40">
                                        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)] rounded-t-lg">
                                            <div className="flex items-center gap-2">
                                                <Badge variant="outline" className="font-mono">{quota.name}</Badge>
                                                <span className="text-xs text-[var(--m3e-on-surface-variant)]">blank removes a key</span>
                                            </div>
                                            <M3eButton
                                                variant="outlined"
                                                onClick={() => saveQuota(quota.name)}
                                                disabled={saving === `quota:${quota.name}`}
                                            >
                                                <Icon name="save" slot="icon" className="text-[16px]" />
                                                {saving === `quota:${quota.name}` ? 'Saving...' : 'Save'}
                                            </M3eButton>
                                        </div>
                                        <table className="w-full text-sm">
                                            <thead>
                                                <tr className="border-b border-[var(--m3e-outline-variant)]/30 text-left text-[var(--m3e-on-surface-variant)]">
                                                    <th className="py-2 px-4 font-medium">Resource</th>
                                                    <th className="py-2 px-4 font-medium">Hard limit</th>
                                                    <th className="py-2 px-4 font-medium">Used</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {Object.keys({ ...quota.hard, ...quota.used }).sort().map((key) => (
                                                    <tr key={key} className="border-b border-[var(--m3e-outline-variant)]/30 last:border-0">
                                                        <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface-variant)]">{key}</td>
                                                        <td className="py-2 px-4">
                                                            <Input
                                                                className="h-8 max-w-[160px] font-mono text-xs"
                                                                value={quotaDrafts[quota.name]?.[key] ?? ''}
                                                                placeholder="(not set)"
                                                                onChange={(e) => setQuotaDrafts((drafts) => ({
                                                                    ...drafts,
                                                                    [quota.name]: { ...(drafts[quota.name] || {}), [key]: e.target.value },
                                                                }))}
                                                            />
                                                        </td>
                                                        <td className="py-2 px-4 font-mono text-xs text-[var(--m3e-on-surface-variant)]">{quota.used[key] ?? '-'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div>
                        <h3 className="text-sm font-semibold text-[var(--m3e-on-surface)] uppercase tracking-wide mb-3">Limit Ranges</h3>
                        {limitRanges.length === 0 ? (
                            <p className="py-6 text-center text-sm text-[var(--m3e-on-surface-variant)]">No limit ranges in this namespace</p>
                        ) : (
                            <div className="space-y-6">
                                {limitRanges.map((limit) => {
                                    const draft = limitDrafts[limit.name] || limit;
                                    return (
                                        <div key={limit.name} className="rounded-lg border border-[var(--m3e-outline-variant)]/40">
                                            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)] rounded-t-lg">
                                                <Badge variant="outline" className="font-mono">{limit.name}</Badge>
                                                <M3eButton
                                                    variant="outlined"
                                                    onClick={() => saveLimitRange(limit.name)}
                                                    disabled={saving === `limit:${limit.name}`}
                                                >
                                                    <Icon name="save" slot="icon" className="text-[16px]" />
                                                    {saving === `limit:${limit.name}` ? 'Saving...' : 'Save'}
                                                </M3eButton>
                                            </div>
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4">
                                                {([
                                                    ['default_cpu', 'Default CPU'],
                                                    ['default_memory', 'Default memory'],
                                                    ['default_request_cpu', 'Request CPU'],
                                                    ['default_request_memory', 'Request memory'],
                                                ] as const).map(([field, label]) => (
                                                    <label key={field} className="space-y-1.5 text-sm">
                                                        <span className="text-xs font-medium text-[var(--m3e-on-surface-variant)]">{label}</span>
                                                        <Input
                                                            className="font-mono text-xs"
                                                            value={draft[field] ?? ''}
                                                            onChange={(e) => setLimitDrafts((drafts) => ({
                                                                ...drafts,
                                                                [limit.name]: { ...(drafts[limit.name] || limit), [field]: e.target.value },
                                                            }))}
                                                        />
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Cluster workloads */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                <Card className="bg-[var(--app-surface-1)]">
                    <SectionHeader
                        icon={Boxes}
                        title={`Pods (${visiblePods.length})`}
                        description="Workloads in the nexus namespace, refreshed every 10s"
                        actions={
                            <div className="flex items-center gap-3">
                                <label className="flex items-center gap-2 whitespace-nowrap text-xs text-[var(--m3e-on-surface-variant)] cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={showCompletedPods}
                                        onChange={(e) => setShowCompletedPods(e.target.checked)}
                                    />
                                    Show completed
                                </label>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={refreshDynamic} disabled={refreshing} title="Refresh pods">
                                    {refreshing ? <InlineLoading size={14} /> : <RefreshCw className="w-3.5 h-3.5" />}
                                </Button>
                            </div>
                        }
                    />
                    <CardContent>
                        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-[var(--m3e-surface)]">
                                    <tr className="border-b border-[var(--m3e-outline-variant)]/40 text-left text-[var(--m3e-on-surface-variant)]">
                                        <th className="py-2 px-3 font-medium">Pod</th>
                                        <th className="py-2 px-3 font-medium">Status</th>
                                        <th className="py-2 px-3 font-medium">Ready</th>
                                        <th className="py-2 px-3 font-medium">Restarts</th>
                                        <th className="py-2 px-3 font-medium">Age</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visiblePods.length === 0 && <EmptyRow colSpan={5} message="No pods" />}
                                    {visiblePods.map((pod) => (
                                        <tr key={pod.name} className="border-b border-[var(--m3e-outline-variant)]/30 last:border-0">
                                            <td className="py-2 px-3">
                                                <p className="font-mono text-xs text-[var(--m3e-on-surface)] truncate max-w-[220px]" title={pod.name}>{pod.name}</p>
                                                {pod.error && <p className="text-[11px] text-red-500">{pod.error}</p>}
                                            </td>
                                            <td className="py-2 px-3">
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        pod.status === 'Running' ? 'border-green-200 text-green-700 bg-green-50' :
                                                        pod.status === 'Succeeded' ? 'border-blue-200 text-blue-700 bg-blue-50' :
                                                        pod.status === 'Pending' ? 'border-amber-200 text-amber-700 bg-amber-50' :
                                                        'border-red-200 text-red-700 bg-red-50'
                                                    }
                                                >
                                                    {pod.status}
                                                </Badge>
                                            </td>
                                            <td className="py-2 px-3 font-mono text-xs">{pod.ready}</td>
                                            <td className="py-2 px-3">
                                                <span className={pod.restarts > 0 ? 'text-amber-600 font-medium' : 'text-[var(--m3e-on-surface-variant)]'}>{pod.restarts}</span>
                                            </td>
                                            <td className="py-2 px-3 text-xs text-[var(--m3e-on-surface-variant)]">{formatAge(pod.age_seconds)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>

                <div className="space-y-6">
                    <Card className="bg-[var(--app-surface-1)]">
                        <SectionHeader
                            icon={ServerCog}
                            title={`Nodes (${nodes.length})`}
                            description="K3s control plane and workers"
                            actions={
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={refreshDynamic} disabled={refreshing} title="Refresh nodes">
                                    {refreshing ? <InlineLoading size={14} /> : <RefreshCw className="w-3.5 h-3.5" />}
                                </Button>
                            }
                        />
                        <CardContent>
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-[var(--m3e-outline-variant)]/40 text-left text-[var(--m3e-on-surface-variant)]">
                                        <th className="py-2 px-3 font-medium">Node</th>
                                        <th className="py-2 px-3 font-medium">Status</th>
                                        <th className="py-2 px-3 font-medium">Pods</th>
                                        <th className="py-2 px-3 font-medium">CPU</th>
                                        <th className="py-2 px-3 font-medium">Memory</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {nodes.length === 0 && <EmptyRow colSpan={5} message="No nodes" />}
                                    {nodes.map((node) => (
                                        <tr key={node.name} className="border-b border-[var(--m3e-outline-variant)]/30 last:border-0">
                                            <td className="py-2 px-3 font-mono text-xs text-[var(--m3e-on-surface)]">{node.name}</td>
                                            <td className="py-2 px-3">
                                                <Badge
                                                    variant="outline"
                                                    className={node.status === 'Ready'
                                                        ? 'border-green-200 text-green-700 bg-green-50'
                                                        : 'border-red-200 text-red-700 bg-red-50'}
                                                >
                                                    {node.status}
                                                </Badge>
                                            </td>
                                            <td className="py-2 px-3 font-mono text-xs">{node.pods_ready}/{node.pods_max}</td>
                                            <td className="py-2 px-3 text-xs text-[var(--m3e-on-surface-variant)]">{node.cpu_percent}%</td>
                                            <td className="py-2 px-3 text-xs text-[var(--m3e-on-surface-variant)]">{node.memory_percent}%</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>

                    <Card className="bg-[var(--app-surface-1)]">
                        <SectionHeader
                            icon={Network}
                            title={`Network Policies (${policies.length})`}
                            description="Isolation rules for the nexus namespace"
                            actions={
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={refreshDynamic} disabled={refreshing} title="Refresh network policies">
                                    {refreshing ? <InlineLoading size={14} /> : <RefreshCw className="w-3.5 h-3.5" />}
                                </Button>
                            }
                        />
                        <CardContent>
                            {policies.length === 0 ? (
                                <div className="py-6 text-center">
                                    <AlertTriangle className="w-8 h-8 mx-auto mb-2 text-amber-400" />
                                    <p className="text-sm text-[var(--m3e-on-surface-variant)]">No network policies found</p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {policies.map((policy) => (
                                        <div key={`${policy.namespace}/${policy.name}`} className="flex items-center justify-between rounded-lg border border-[var(--m3e-outline-variant)]/30 px-3 py-2">
                                            <div className="flex items-center gap-2">
                                                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                                                <span className="font-mono text-xs text-[var(--m3e-on-surface)]">{policy.name}</span>
                                                <span className="text-xs text-[var(--m3e-on-surface-variant)]">{policy.namespace}</span>
                                            </div>
                                            <Badge variant="outline" className="border-emerald-200 text-emerald-700 bg-emerald-50">{policy.status}</Badge>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                </div>
            </div>

            <Card className="bg-[var(--app-surface-1)]">
                <SectionHeader
                    icon={Clock}
                    title={`Session History (${history?.pagination.total ?? 0})`}
                    description="Measured from engine telemetry · ended sessions keep their final duration" 
                    actions={
                        <div className="flex flex-nowrap items-center justify-end gap-2">
                            {orphanCount > 0 && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={cleanupOrphans}
                                    disabled={cleaningOrphans}
                                    className="shrink-0 text-[var(--warning)]"
                                    style={{ borderColor: 'var(--warning)' }}
                                    title="Remove stale session records whose pod no longer exists"
                                >
                                    <AlertTriangle className="w-4 h-4 mr-2" />
                                    {cleaningOrphans ? 'Cleaning...' : `Clean ${orphanCount} orphan${orphanCount > 1 ? 's' : ''}`}
                                </Button>
                            )}
                            <select
                                value={historyStatus}
                                onChange={(e) => {
                                    setHistoryStatus(e.target.value);
                                    setHistoryPage(1);
                                }}
                                className="h-9 shrink-0 rounded-lg border border-[var(--m3e-outline-variant)] bg-transparent px-2 text-sm text-[var(--m3e-on-surface)]"
                                style={{ width: 140 }}
                            >
                                <option value="">All statuses</option>
                                {['running', 'ended', 'failed', 'unknown'].map((s) => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </select>
                            <Button variant="outline" size="sm" onClick={exportHistory} disabled={!history?.pagination.total}>
                                <Download className="w-4 h-4 mr-2" />
                                Export CSV
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => fetchHistory()}
                                disabled={historyLoading}
                                title="Refresh history"
                            >
                                {historyLoading ? <InlineLoading size={14} /> : <RefreshCw className="w-3.5 h-3.5" />}
                            </Button>
                        </div>
                    }
                />
                <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        {[
                            { label: 'Sessions', value: history?.summary.total_sessions ?? 0, icon: Boxes },
                            { label: 'Hours', value: `${(history?.summary.total_hours ?? 0).toFixed(1)}h`, icon: Clock },
                            { label: 'Users', value: history?.summary.unique_users ?? 0, icon: Users },
                            { label: 'Running', value: history?.summary.running ?? 0, icon: Play },
                        ].map((stat) => (
                            <div key={stat.label} className="rounded-xl border border-[var(--m3e-outline-variant)]/30 px-3 py-2">
                                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--m3e-on-surface-variant)]">
                                    <stat.icon className="w-3.5 h-3.5" />
                                    {stat.label}
                                </p>
                                <p className="mt-0.5 text-lg font-semibold text-[var(--m3e-on-surface)]">{stat.value}</p>
                            </div>
                        ))}
                    </div>
                    {history && (history.summary.running > 0 || history.summary.failed > 0 || history.summary.incomplete > 0) && (
                        <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                            {history.summary.running} running · {history.summary.failed} failed · {history.summary.incomplete} incomplete (ended without an end event)
                        </p>
                    )}
                    <div className="max-h-[520px] overflow-y-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b border-[var(--m3e-outline-variant)]/40 text-left text-[var(--m3e-on-surface-variant)]">
                                    <th className="py-2 px-1.5 font-medium">User / Session</th>
                                    <th className="py-2 px-1.5 font-medium">Started</th>
                                    <th className="py-2 px-1.5 font-medium">Duration</th>
                                    <th className="py-2 px-1.5 font-medium">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(!history || history.sessions.length === 0) && (
                                    <EmptyRow colSpan={4} message={historyLoading ? 'Loading session history…' : 'No session history yet'} />
                                )}
                                {(history?.sessions || []).map((session) => (
                                    <tr key={session.session_id} className="border-b border-[var(--m3e-outline-variant)]/30 last:border-0">
                                        <td className="py-2 px-1.5 align-top">
                                            <p className="font-medium text-[var(--m3e-on-surface)]">{session.username}</p>
                                            <p className="text-[11px] text-[var(--m3e-on-surface-variant)]">{session.email || session.session_type || '—'}</p>
                                            <code className="mt-0.5 inline-block max-w-[120px] truncate rounded bg-[var(--app-surface-2)] px-1 py-0.5 font-mono text-[10px] text-[var(--m3e-on-surface-variant)]" title={session.session_id}>
                                                {session.session_id}
                                            </code>
                                        </td>
                                        <td className="py-2 px-1.5 align-top whitespace-nowrap text-[11px] text-[var(--m3e-on-surface-variant)]">
                                            {session.started_at
                                                ? new Date(session.started_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                                                : 'N/A'}
                                        </td>
                                        <td className="py-2 px-1.5 align-top whitespace-nowrap text-[11px] text-[var(--m3e-on-surface-variant)]">
                                            {session.duration_mins} min
                                        </td>
                                        <td className="py-2 px-1.5 align-top">
                                            <Badge
                                                variant="outline"
                                                title={session.incomplete ? 'Ended without an end event: duration is a lower bound' : session.status}
                                                className={`whitespace-nowrap ${STATUS_TONES[session.status] || 'border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)] bg-[var(--app-surface-1)]'}`}
                                            >
                                                {session.status}{session.incomplete ? '*' : ''}
                                            </Badge>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {history && history.pagination.pages > 1 && (
                        <div className="flex items-center justify-between text-xs text-[var(--m3e-on-surface-variant)]">
                            <span>
                                Page {history.pagination.page} of {history.pagination.pages} · {history.pagination.total} sessions
                            </span>
                            <div className="flex items-center gap-2">
                                <Button variant="outline" size="sm" disabled={historyPage <= 1 || historyLoading} onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}>
                                    Previous
                                </Button>
                                <Button variant="outline" size="sm" disabled={historyPage >= history.pagination.pages || historyLoading} onClick={() => setHistoryPage((p) => p + 1)}>
                                    Next
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};

export default AdminInfra;
