import { useState, useEffect } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import { Loading, InlineLoading } from '@/components/Loading';
import { Input, Badge } from '@/components/M3eCompat';
import Icon from '@/components/Icon';
import { M3eBadge } from '@m3e/react/badge';
import { M3eButton } from '@m3e/react/button';
import { M3eCard } from '@m3e/react/card';

interface DockerImage {
    image: string;
    source: 'ghcr' | 'database';
    label: string;
    created_at?: string;
    size?: string;
    tags?: string[];
    in_use?: boolean;
    used_by?: string;
    warning?: string;
    is_orphaned?: boolean;
}

// Multi-container challenge pack
interface ChallengePack {
    id: string;
    pack_name: string;
    display_name: string;
    images: { name: string; image: string; ports: number[] }[];
    combined_ports: number[];
    is_multi_container: boolean;
    created_at: string;
}

interface GHCRConfig {
    username: string;
    token: string;
    connected: boolean;
}

interface GitHubRepo {
    name: string;
    full_name: string;
    html_url: string;
    description?: string;
    private: boolean;
}

interface GitHubFolder {
    name: string;
    path: string;
    type: 'dir' | 'file';
    has_dockerfile?: boolean;
    has_compose?: boolean;
}

const AdminImageRegistry = () => {
    const [images, setImages] = useState<DockerImage[]>([]);
    const [challengePacks, setChallengePacks] = useState<ChallengePack[]>([]);
    const [loading, setLoading] = useState(false);
    const [ghcrConfig, setGhcrConfig] = useState<GHCRConfig>({ username: '', token: '', connected: false });
    const [showToken, setShowToken] = useState(false);
    const [saving, setSaving] = useState(false);
    const [testingConnection, setTestingConnection] = useState(false);
    const [loadingConfig, setLoadingConfig] = useState(true);
    const [isEditing, setIsEditing] = useState(false); // Start as false to prevent flash

    // Build section
    const [buildSource, setBuildSource] = useState<'zip' | 'github'>('zip');
    const [buildFile, setBuildFile] = useState<File | null>(null);
    const [buildName, setBuildName] = useState('');
    const [buildProgress, setBuildProgress] = useState<'idle' | 'uploading' | 'building' | 'pushing' | 'done' | 'error'>('idle');
    const [buildLogs, setBuildLogs] = useState<string[]>([]);

    // GitHub integration state
    const [githubConnected, setGithubConnected] = useState(false);
    const [githubUsername, setGithubUsername] = useState('');
    const [githubRepos, setGithubRepos] = useState<GitHubRepo[]>([]);
    const [loadingGithub, setLoadingGithub] = useState(false);
    const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);
    const [repoFolders, setRepoFolders] = useState<GitHubFolder[]>([]);
    const [selectedFolder, setSelectedFolder] = useState<string>('');
    const [loadingFolders, setLoadingFolders] = useState(false);
    const [folderPreview, setFolderPreview] = useState<{
        has_dockerfile: boolean;
        has_compose: boolean;
        files: string[];
        subdirectories?: string[];
        can_build: boolean;
    } | null>(null);

    // ZIP Preview state
    const [zipPreview, setZipPreview] = useState<{
        files: { name: string; size: number; is_dir: boolean }[];
        total_files: number;
        total_size: number;
        all_files_count: number;
        has_dockerfile: boolean;
        has_docker_compose: boolean;
        dockerfile_content?: string;
        docker_compose_content?: string;
        detected_ports: number[];
        port_detection_info?: {
            sources: string[];
            details: Record<string, number[]>;
        };
        additional_dockerfiles?: string[];  // Paths where extra Dockerfiles were found
        has_wrapper_folder?: boolean;
        wrapper_folder?: string | null;
    } | null>(null);
    const [loadingZipPreview, setLoadingZipPreview] = useState(false);
    const [showFileModal, setShowFileModal] = useState<'dockerfile' | 'compose' | null>(null);

    // Active tab for viewing images vs packs
    const [imagesTab, setImagesTab] = useState<'images' | 'packs'>('images');

    useEffect(() => {
        fetchGHCRConfig();
        fetchImages();
        checkGithubStatus();
    }, []);

    const fetchGHCRConfig = async () => {
        setLoadingConfig(true);
        try {
            const res = await axios.get(`${API}/admin/settings/ghcr`);
            setGhcrConfig(res.data);
            // If not connected, show edit mode
            if (!res.data.connected) {
                setIsEditing(true);
            }
        } catch (err) {
            // Config not set yet
            setIsEditing(true);
        } finally {
            setLoadingConfig(false);
        }
    };

    const fetchImages = async () => {
        setLoading(true);
        try {
            const res = await axios.get(`${API}/admin/docker-images`);
            // Show all images (GHCR + Database)
            setImages(res.data.images || []);
            setChallengePacks(res.data.packs || []);
        } catch (err) {
            toast.error('Failed to fetch images');
        }
        setLoading(false);
    };

    // GitHub integration functions
    const checkGithubStatus = async () => {
        try {
            const res = await axios.get(`${API}/admin/github/status`);
            setGithubConnected(res.data.connected);
            setGithubUsername(res.data.username || '');
        } catch (e) {
            setGithubConnected(false);
        }
    };

    const connectGithub = () => {
        const popup = window.open(
            `${API}/oauth/github/authorize/admin`,
            'github-auth',
            'width=600,height=700'
        );
        // Listen for OAuth completion
        const handleMessage = (event: MessageEvent) => {
            if (event.data?.type === 'github-oauth-success') {
                checkGithubStatus();
                fetchGithubRepos();
            }
        };
        window.addEventListener('message', handleMessage);
    };

    const disconnectGithub = async () => {
        try {
            await axios.post(`${API}/admin/github/disconnect`);
            setGithubConnected(false);
            setGithubUsername('');
            setGithubRepos([]);
            toast.success('GitHub disconnected');
        } catch (e) {
            toast.error('Failed to disconnect GitHub');
        }
    };

    const fetchGithubRepos = async () => {
        setLoadingGithub(true);
        try {
            const res = await axios.get(`${API}/admin/github/repos`);
            setGithubRepos(res.data.repos || []);
        } catch (e) {
            toast.error('Failed to fetch repos');
        } finally {
            setLoadingGithub(false);
        }
    };

    const fetchRepoFolders = async (repo: GitHubRepo, path: string = '') => {
        setLoadingFolders(true);
        try {
            const res = await axios.get(`${API}/admin/github/repo-contents`, {
                params: { repo: repo.full_name, path }
            });
            setRepoFolders(res.data.contents || []);
        } catch (e) {
            toast.error('Failed to fetch folder contents');
        } finally {
            setLoadingFolders(false);
        }
    };

    const previewGithubFolder = async (repo: GitHubRepo, folderPath: string) => {
        try {
            const res = await axios.get(`${API}/admin/github/preview-folder`, {
                params: { repo: repo.full_name, path: folderPath }
            });
            setFolderPreview(res.data);
            setSelectedFolder(folderPath);
        } catch (e) {
            toast.error('Failed to preview folder');
        }
    };

    const buildFromGithub = async () => {
        if (!selectedRepo || !selectedFolder || !buildName.trim()) {
            toast.error('Please select a repo, folder, and enter a name');
            return;
        }

        setBuildProgress('building');
        setBuildLogs(['Starting build from GitHub...']);

        try {
            const res = await axios.post(`${API}/admin/images/build-from-github`, {
                repo: selectedRepo.full_name,
                path: selectedFolder,
                image_name: buildName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-')
            });

            if (res.data.status === 'success') {
                setBuildProgress('done');
                setBuildLogs(prev => [...prev, '✅ Build complete!', `Image: ${res.data.image_url}`]);
                toast.success('Image built and pushed successfully!');
                fetchImages();
            } else {
                throw new Error(res.data.message || 'Build failed');
            }
        } catch (e: any) {
            setBuildProgress('error');
            setBuildLogs(prev => [...prev, `❌ Error: ${e.message}`]);
            toast.error(e.response?.data?.detail || 'Build failed');
        }
    };

    const isLocalRegistry = Boolean(
        ghcrConfig.username &&
        (ghcrConfig.username.includes(':') ||
            ghcrConfig.username.includes('localhost') ||
            ghcrConfig.username.includes('127.0.0.1'))
    );

    const saveGHCRConfig = async () => {
        if (!isLocalRegistry && ghcrConfig.token === '***') {
            toast.error('Please enter your token again');
            return;
        }
        setSaving(true);
        try {
            await axios.post(`${API}/admin/settings/ghcr`, {
                username: ghcrConfig.username,
                token: ghcrConfig.token
            });
            toast.success('Registry configuration saved!');
            setGhcrConfig(prev => ({ ...prev, connected: true }));
            setIsEditing(false);
            await fetchImages();
        } catch (err) {
            toast.error('Failed to save configuration');
        }
        setSaving(false);
    };

    const testConnection = async () => {
        if (!isLocalRegistry && (!ghcrConfig.token || ghcrConfig.token === '***')) {
            toast.error('Please enter your token first');
            return;
        }
        setTestingConnection(true);
        try {
            const res = await axios.post(`${API}/admin/settings/ghcr/test`, {
                username: ghcrConfig.username,
                token: ghcrConfig.token
            });
            if (res.data.success) {
                toast.success(res.data.message || 'Connection successful! ✓');
                setGhcrConfig(prev => ({ ...prev, connected: true }));
            } else {
                toast.error(res.data.error || 'Connection failed');
                setGhcrConfig(prev => ({ ...prev, connected: false }));
            }
        } catch (err: any) {
            toast.error(err.response?.data?.detail || 'Connection test failed');
            setGhcrConfig(prev => ({ ...prev, connected: false }));
        }
        setTestingConnection(false);
    };

    const handleBuildUpload = async () => {
        if (!buildFile) {
            toast.error('Please select a ZIP file');
            return;
        }
        if (!buildName.trim()) {
            toast.error('Please enter an image name');
            return;
        }

        const formData = new FormData();
        formData.append('file', buildFile);
        formData.append('image_name', buildName.toLowerCase().replace(/[^a-z0-9-]/g, '-'));

        setBuildProgress('uploading');
        setBuildLogs(['Uploading ZIP file...']);

        try {
            const res = await axios.post(`${API}/admin/images/build`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
                onUploadProgress: (progressEvent) => {
                    if (progressEvent.total) {
                        const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                        setBuildLogs([`Uploading... ${percent}%`]);
                    }
                }
            });

            if (res.data.status === 'success') {
                setBuildProgress('done');
                setBuildLogs(prev => [...prev, `Image built and pushed!`, ` ${res.data.image}`]);
                toast.success('Image built and pushed to GHCR!');
                // Reset form
                setBuildFile(null);
                setBuildName('');
                fetchImages();
            } else {
                throw new Error(res.data.error || 'Build failed');
            }
        } catch (err: any) {
            setBuildProgress('error');
            const errorMsg = err.response?.data?.detail || err.message;
            setBuildLogs(prev => [...prev, ` Error: ${errorMsg}`]);
            toast.error('Build failed');
        }
    };

    const resetBuild = () => {
        setBuildProgress('idle');
        setBuildLogs([]);
        setBuildFile(null);
        setBuildName('');
        setZipPreview(null);
    };

    const deleteImage = async (imageName: string) => {
        if (!confirm(`Delete image reference for ${imageName}? This removes it from the database but not from GHCR.`)) return;

        try {
            const res = await axios.delete(`${API}/admin/images/${encodeURIComponent(imageName)}`);
            if (res.data.success) {
                toast.success('Image reference removed');
                if (res.data.challenges_affected > 0) {
                    toast.info(`Note: ${res.data.challenges_affected} challenge(s) still use this image`);
                }
            } else {
                toast.info(res.data.message);
            }
            fetchImages();
        } catch (err) {
            toast.error('Failed to delete image');
        }
    };

    const cleanupOrphans = async () => {
        const orphanCount = images.filter(img => img.is_orphaned).length;
        if (orphanCount === 0) {
            toast.error('No orphaned images to clean up');
            return;
        }
        if (!confirm(`Clean up ${orphanCount} orphaned image(s)? This will remove references to images deleted from GHCR.`)) return;

        try {
            setLoading(true);
            const res = await axios.post(`${API}/admin/images/cleanup-orphans`);
            if (res.data.success) {
                toast.success(`Cleaned up ${res.data.cleaned_count} orphaned image(s)`);
                fetchImages();
            } else {
                toast.error(res.data.message);
            }
        } catch (err) {
            toast.error('Failed to cleanup orphaned images');
        } finally {
            setLoading(false);
        }
    };

    const deletePack = async (packId: string, packName: string) => {
        if (!confirm(`Delete challenge pack "${packName}"? This will remove the pack configuration but not the images from GHCR.`)) return;

        try {
            const res = await axios.delete(`${API}/admin/challenge-packs/${packId}`);
            if (res.data.success) {
                toast.success('Challenge pack deleted');
                fetchImages();
            } else {
                toast.error(res.data.message || 'Failed to delete pack');
            }
        } catch (err: any) {
            toast.error(err.response?.data?.detail || 'Failed to delete pack');
        }
    };

    const orphanCount = images.filter(img => img.is_orphaned).length;

    if (loadingConfig) {
        return (
            <div className="p-8 max-w-7xl mx-auto flex items-center justify-center min-h-[400px]">
                <Loading label="Loading Configuration..." size={32} />
            </div>
        );
    }

    return (
        <div className="m3e-form-fields p-8 max-w-7xl mx-auto">
            {/* Header */}
            <div className="mb-8 flex items-center justify-between">
                <div>
                    <h1 className="flex items-center gap-3 text-2xl font-black tracking-tight text-[var(--m3e-on-surface)]">
                        <img src="/logo.png" alt="RLabZ" className="w-8 h-8" />
                        Image Registry
                    </h1>
                    <p className="mt-1 text-sm text-[var(--m3e-on-surface-variant)]">Manage Docker images for CTF challenges</p>
                </div>
            </div>

            {/* GHCR Configuration */}
            <M3eCard variant="outlined" className="m3e-card-tonal mb-8">
                <div className="p-6">
                <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--app-surface-2)]">
                            <img src="/github-mark.svg" alt="GitHub" className="w-6 h-6" />
                        </div>
                        <div>
                            <h2 className="font-semibold text-[var(--m3e-on-surface)]">GitHub Container Registry</h2>
                            <p className="text-sm text-[var(--m3e-on-surface-variant)]">Connect your GitHub account to store images</p>
                        </div>
                    </div>
                    {ghcrConfig.connected && !isEditing && (
                        <M3eBadge style={{ '--m3e-badge-container-color': '#D7F5DC', '--m3e-badge-color': '#0A5220' } as React.CSSProperties}>
                            <span className="flex items-center gap-1 font-semibold">
                                <Icon name="check_circle" filled className="text-[14px]" /> Connected
                            </span>
                        </M3eBadge>
                    )}
                </div>

                {/* Saved Configuration View */}
                {!isEditing && ghcrConfig.connected ? (
                    <div className="overflow-hidden rounded-xl bg-[var(--app-surface-2)]">
                        <div className="flex items-center justify-between gap-4 p-5">
                            <div className="flex items-center gap-4">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">
                                        {isLocalRegistry ? 'Registry Host:' : 'Username:'}
                                    </span>
                                    <span className="rounded bg-[var(--app-surface-1)] px-2 py-0.5 font-mono text-sm text-[var(--m3e-on-surface)]">{ghcrConfig.username}</span>
                                </div>
                                {!isLocalRegistry ? (
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-medium text-[var(--m3e-on-surface-variant)]">Token:</span>
                                        <span className="rounded bg-[var(--app-surface-1)] px-2 py-0.5 font-mono text-sm text-[var(--m3e-on-surface)]">ghp_••••••••••••</span>
                                    </div>
                                ) : (
                                    <Badge className="bg-[var(--m3e-secondary-container)] text-xs text-[var(--m3e-on-secondary-container)]">
                                        Local Registry
                                    </Badge>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                <M3eButton variant="outlined" onClick={() => setIsEditing(true)}>
                                    <Icon name="edit" slot="icon" className="text-[16px]" />
                                    Edit
                                </M3eButton>
                                {!isLocalRegistry && (
                                    <a
                                        href={`https://github.com/${ghcrConfig.username}?tab=packages`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-sm text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
                                    >
                                        <Icon name="open_in_new" className="text-[14px]" />
                                        View on GitHub
                                    </a>
                                )}
                            </div>
                        </div>
                        <div className="flex items-center gap-2 border-t border-[var(--m3e-outline-variant)]/40 px-5 py-3">
                            <Icon name="check_circle" className="text-[16px] text-[var(--m3e-primary)]" />
                            <span className="text-sm text-[var(--m3e-on-surface-variant)]">Configuration active and working</span>
                        </div>
                    </div>
                ) : (
                    /* Edit Configuration Form */
                    <>
                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-sm font-medium text-[var(--m3e-on-surface-variant)]">
                                    Registry Host / GitHub Username
                                </label>
                                <Input
                                    value={ghcrConfig.username}
                                    onChange={(e) => setGhcrConfig(prev => ({ ...prev, username: e.target.value }))}
                                    placeholder="e.g., localhost:5000 or RLabZ"
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-sm font-medium text-[var(--m3e-on-surface-variant)]">
                                    Personal Access Token
                                    <span className="ml-1 font-normal text-[var(--m3e-on-surface-variant)]">
                                        {isLocalRegistry ? '(optional for local registry)' : '(write:packages scope)'}
                                    </span>
                                </label>
                                <div className="relative">
                                    <Input
                                        type={showToken ? 'text' : 'password'}
                                        value={ghcrConfig.token}
                                        onChange={(e) => setGhcrConfig(prev => ({ ...prev, token: e.target.value }))}
                                        placeholder={isLocalRegistry ? "Not required for local registry" : "••••••••"}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowToken(!showToken)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
                                    >
                                        {showToken ? <Icon name="visibility_off" className="text-[16px]" /> : <Icon name="visibility" className="text-[16px]" />}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="mt-4 flex gap-3">
                            <M3eButton
                                onClick={testConnection}
                                disabled={testingConnection || !ghcrConfig.username || (!isLocalRegistry && (!ghcrConfig.token || ghcrConfig.token === '***'))}
                                variant="outlined"
                            >
                                {testingConnection ? (
                                    <>
                                        <InlineLoading className="mr-2" />
                                        Testing...
                                    </>
                                ) : (
                                    <>
                                        <Icon name="link" slot="icon" className="text-[16px]" />
                                        Test Connection
                                    </>
                                )}
                            </M3eButton>
                            <M3eButton
                                onClick={saveGHCRConfig}
                                variant="filled"
                                disabled={saving || !ghcrConfig.username || (!isLocalRegistry && (!ghcrConfig.token || ghcrConfig.token === '***'))}
                            >
                                {saving ? 'Saving...' : 'Save Configuration'}
                            </M3eButton>
                            {ghcrConfig.connected && (
                                <M3eButton
                                    variant="text"
                                    onClick={() => setIsEditing(false)}
                                >
                                    Cancel
                                </M3eButton>
                            )}
                        </div>
                    </>
                )}
                </div>
            </M3eCard>

            {/* Build New Image */}
            <M3eCard variant="outlined" className="m3e-card-tonal mb-8">
                <div className="p-6">
                <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--m3e-primary-container)]">
                            <Icon name="upload" className="text-[20px] text-[var(--m3e-on-primary-container)]" />
                        </div>
                        <div>
                            <h2 className="font-semibold text-[var(--m3e-on-surface)]">Build New Image</h2>
                            <p className="text-sm text-[var(--m3e-on-surface-variant)]">Upload ZIP or import from GitHub repository</p>
                        </div>
                    </div>
                </div>

                {/* Source Tabs */}
                <div className="mb-4 flex w-fit gap-1 rounded-full bg-[var(--app-surface-2)] p-1">
                    <button
                        onClick={() => { setBuildSource('zip'); setSelectedRepo(null); setSelectedFolder(''); setFolderPreview(null); }}
                        className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors ${buildSource === 'zip' ? 'bg-[var(--m3e-surface)] font-semibold text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                            }`}
                    >
                        <Icon name="upload" className="text-[16px]" />
                        Upload ZIP
                    </button>
                    <button
                        onClick={() => { setBuildSource('github'); if (githubConnected) fetchGithubRepos(); }}
                        className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors ${buildSource === 'github' ? 'bg-[var(--m3e-surface)] font-semibold text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                            }`}
                    >
                        <Icon name="account_tree" className="text-[16px]" />
                        From GitHub
                    </button>
                </div>

                {/* ZIP Upload Section */}
                {buildSource === 'zip' && (
                    <>
                        <div className="grid gap-4 md:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-sm font-medium text-[var(--m3e-on-surface-variant)]">Image Name</label>
                                <Input
                                    value={buildName}
                                    onChange={(e) => setBuildName(e.target.value)}
                                    placeholder="e.g., linux-basics, web-exploit"
                                    disabled={buildProgress === 'uploading' || buildProgress === 'building' || buildProgress === 'pushing'}
                                />
                                <p className="mt-1 text-xs text-[var(--m3e-on-surface-variant)]">
                                    Will be: ghcr.io/{ghcrConfig.username?.toLowerCase() || 'username'}/{buildName.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'image-name'}:latest
                                </p>
                            </div>
                            <div>
                                <label className="mb-1 flex items-center justify-between text-sm font-medium text-[var(--m3e-on-surface-variant)]">
                                    <span>ZIP File</span>
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-amber-600">Max 300MB</span>
                                </label>
                                <input
                                    type="file"
                                    accept=".zip"
                                    onChange={async (e) => {
                                        const file = e.target.files?.[0] || null;
                                        setBuildFile(file);

                                        if (file) {
                                            // Skip preview for files larger than 50MB
                                            if (file.size > 50 * 1024 * 1024) {
                                                setZipPreview(null);
                                                toast.info('File too large for preview (>50MB). Build will still work.');
                                                return;
                                            }

                                            // Fetch ZIP preview
                                            setLoadingZipPreview(true);
                                            try {
                                                const formData = new FormData();
                                                formData.append('file', file);
                                                const res = await axios.post(`${API}/admin/preview-zip`, formData);
                                                setZipPreview(res.data);
                                            } catch (err) {
                                                console.error('ZIP preview failed', err);
                                                setZipPreview(null);
                                            } finally {
                                                setLoadingZipPreview(false);
                                            }
                                        } else {
                                            setZipPreview(null);
                                        }
                                    }}
                                    disabled={buildProgress === 'uploading' || buildProgress === 'building' || buildProgress === 'pushing'}
                                    className="block w-full text-sm text-[var(--m3e-on-surface-variant)] file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-[var(--app-surface-2)] file:text-[var(--m3e-on-surface)] hover:file:bg-[var(--app-surface-3)] disabled:opacity-50"
                                />
                                <p className="text-[10px] text-[var(--m3e-on-surface-variant)] mt-1">
                                    💡 Files over 50MB won't show preview but will still build successfully
                                </p>
                            </div>

                        </div>

                        {/* ZIP Preview Section */}
                        {loadingZipPreview && (
                            <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-[var(--app-surface-2)] py-4 text-center">
                                <InlineLoading />
                                <span className="text-sm text-[var(--m3e-on-surface-variant)]">Scanning ZIP contents...</span>
                            </div>
                        )}

                        {zipPreview && buildFile && !loadingZipPreview && (
                            <div className="mt-4 overflow-hidden rounded-xl bg-[var(--app-surface-2)]">
                                <div className="flex items-center justify-between border-b border-[var(--m3e-outline-variant)]/40 px-4 py-2">
                                    <div className="flex items-center gap-2">
                                        <Icon name="package_2" className="text-[16px] text-[var(--m3e-on-surface-variant)]" />
                                        <span className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">ZIP Preview</span>
                                    </div>
                                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                                        {zipPreview.total_files} files • {zipPreview.total_size < 1024 * 1024
                                            ? `${(zipPreview.total_size / 1024).toFixed(1)} KB`
                                            : `${(zipPreview.total_size / 1024 / 1024).toFixed(1)} MB`
                                        }
                                    </span>
                                </div>
                                <div className="p-3 max-h-40 overflow-y-auto font-mono text-[11px] space-y-1">
                                    {!zipPreview.has_dockerfile && (
                                        <div className="p-2 mb-2 bg-red-50 text-red-600 rounded flex items-center gap-2 border border-red-100">
                                            <Icon name="error" className="text-[14px]" />
                                            <span>No Dockerfile found!</span>
                                        </div>
                                    )}
                                    {zipPreview.files.slice(0, 20).map((file, i) => (
                                        <div key={i} className="flex items-center gap-2 text-[var(--m3e-on-surface-variant)] hover:bg-[var(--app-surface-1)] rounded px-1 transition-colors">
                                            <span className="text-[var(--m3e-on-surface-variant)] w-4">{i + 1}.</span>
                                            {file.name.toLowerCase().includes('dockerfile') ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowFileModal('dockerfile')}
                                                    className="text-blue-600 font-medium hover:underline cursor-pointer"
                                                >
                                                    {file.name} 📄
                                                </button>
                                            ) : file.name.toLowerCase().includes('docker-compose') ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowFileModal('compose')}
                                                    className="text-purple-600 font-medium hover:underline cursor-pointer"
                                                >
                                                    {file.name} 📦
                                                </button>
                                            ) : (
                                                <span className={file.is_dir ? 'text-[var(--m3e-on-surface-variant)] italic' : ''}>
                                                    {file.name}{file.is_dir && ' /'}
                                                </span>
                                            )}
                                        </div>
                                    ))}
                                    {zipPreview.files.length > 20 && (
                                        <div className="text-[var(--m3e-on-surface-variant)] text-center pt-2">
                                            ... and {zipPreview.files.length - 20} more files
                                        </div>
                                    )}
                                </div>
                                {/* Detected ports - Enhanced with source info */}
                                {zipPreview.detected_ports.length > 0 && (
                                    <div className="border-t border-[var(--m3e-outline-variant)]/40 px-4 py-3">
                                        <div className="mb-1 flex items-center gap-2">
                                            <Icon name="check_circle" className="text-[14px] text-[var(--m3e-primary)]" />
                                            <span className="text-xs font-semibold text-[var(--m3e-on-surface-variant)]">
                                                Detected ports: <strong className="text-[var(--m3e-on-surface)]">{zipPreview.detected_ports.join(', ')}</strong>
                                            </span>
                                        </div>
                                        {zipPreview.port_detection_info?.sources && zipPreview.port_detection_info.sources.length > 0 && (
                                            <div className="ml-5 text-[10px] text-[var(--m3e-on-surface-variant)]">
                                                From: {zipPreview.port_detection_info.sources.join(' + ')}
                                            </div>
                                        )}
                                    </div>
                                )}
                                {/* Additional Dockerfiles found */}
                                {zipPreview.additional_dockerfiles && zipPreview.additional_dockerfiles.length > 0 && (
                                    <div className="flex items-center gap-2 border-t border-[var(--m3e-outline-variant)]/40 px-4 py-2">
                                        <Icon name="description" className="text-[14px] text-[var(--m3e-primary)]" />
                                        <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                                            Additional Dockerfiles: <strong>{zipPreview.additional_dockerfiles.join(', ')}</strong>
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Build Log - White Background */}
                        {buildProgress !== 'idle' && (
                            <div className="mt-4 max-h-40 overflow-y-auto rounded-xl bg-[var(--app-surface-2)] p-4 font-mono text-sm">
                                {buildLogs.map((log, i) => (
                                    <div
                                        key={i}
                                        className={
                                            log.includes('✅') ? 'text-emerald-600' :
                                                log.includes('❌') ? 'text-red-600' :
                                                    log.includes('📦') ? 'text-blue-600 font-medium' :
                                                        'text-[var(--m3e-on-surface-variant)]'
                                        }
                                    >
                                        {log}
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="mt-4 flex gap-3">
                            <M3eButton
                                variant="filled"
                                onClick={handleBuildUpload}
                                disabled={buildProgress === 'uploading' || buildProgress === 'building' || buildProgress === 'pushing' || !ghcrConfig.connected || !buildFile || !buildName}
                            >
                                {buildProgress === 'uploading' || buildProgress === 'building' || buildProgress === 'pushing'
                                    ? (buildProgress === 'uploading' ? 'Uploading...' : buildProgress === 'building' ? 'Building...' : 'Pushing...')
                                    : 'Build & Push Image'}
                            </M3eButton>
                            {(buildProgress === 'done' || buildProgress === 'error') && (
                                <M3eButton variant="outlined" onClick={resetBuild}>
                                    Build Another
                                </M3eButton>
                            )}
                        </div>

                        {!ghcrConfig.connected && (
                            <p className="mt-3 flex items-center gap-1 text-sm text-amber-600">
                                <Icon name="error" className="text-[16px]" />
                                Connect Registry above before building
                            </p>
                        )}
                    </>
                )}

                {/* GitHub Source Section */}
                {buildSource === 'github' && (
                    <div className="space-y-4">
                        {!githubConnected ? (
                            <div className="rounded-xl bg-[var(--app-surface-2)] py-8 text-center">
                                <img src="/github-mark.svg" alt="GitHub" className="w-12 h-12 mx-auto mb-4 opacity-50" />
                                <h4 className="font-medium text-[var(--m3e-on-surface)] mb-2">Connect GitHub to browse repositories</h4>
                                <p className="text-sm text-[var(--m3e-on-surface-variant)] mb-4">Your GHCR token will be used to access your repos</p>
                                {ghcrConfig.connected ? (
                                    <M3eButton variant="filled" onClick={() => { checkGithubStatus(); fetchGithubRepos(); }}>
                                        <Icon name="account_tree" slot="icon" className="text-[16px]" />
                                        Load Repositories
                                    </M3eButton>
                                ) : (
                                    <p className="text-sm text-amber-600">
                                        <Icon name="error" className="mr-1 inline text-[16px]" />
                                        Configure GHCR first
                                    </p>
                                )}
                            </div>
                        ) : (
                            <>
                                {/* Repo Selection */}
                                <div>
                                    <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Select Repository</label>
                                    {loadingGithub ? (
                                        <div className="text-center py-4 text-[var(--m3e-on-surface-variant)]">Loading repos...</div>
                                    ) : (
                                        <select
                                            value={selectedRepo?.full_name || ''}
                                            onChange={(e) => {
                                                const repo = githubRepos.find(r => r.full_name === e.target.value);
                                                setSelectedRepo(repo || null);
                                                setRepoFolders([]);
                                                setSelectedFolder('');
                                                setFolderPreview(null);
                                                if (repo) fetchRepoFolders(repo, '');
                                            }}
                                            className="w-full rounded-lg border border-[var(--m3e-outline-variant)]/60 bg-[var(--m3e-surface)] px-3 py-2 text-[var(--m3e-on-surface)] focus:border-transparent focus:ring-2 focus:ring-[var(--m3e-primary)]"
                                        >
                                            <option value="">-- Select a repository --</option>
                                            {githubRepos.map(repo => (
                                                <option key={repo.full_name} value={repo.full_name}>
                                                    {repo.private && '🔒 '}{repo.name}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </div>

                                {/* Folder Browser */}
                                {selectedRepo && (
                                    <div>
                                        <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">
                                            Select Challenge Folder
                                            <span className="text-[var(--m3e-on-surface-variant)] font-normal ml-2">
                                                (must contain Dockerfile or docker-compose.yml)
                                            </span>
                                        </label>
                                        {loadingFolders ? (
                                            <div className="text-center py-4 text-[var(--m3e-on-surface-variant)]">Loading folders...</div>
                                        ) : (
                                            <div className="max-h-48 overflow-y-auto rounded-xl bg-[var(--app-surface-2)]">
                                                {repoFolders.filter(f => f.type === 'dir').map(folder => (
                                                    <button
                                                        key={folder.path}
                                                        type="button"
                                                        onClick={() => previewGithubFolder(selectedRepo, folder.path)}
                                                        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--app-surface-1)] ${selectedFolder === folder.path ? 'bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]' : 'text-[var(--m3e-on-surface)]'
                                                            }`}
                                                    >
                                                        <Icon name="folder_open" className="text-[16px] text-amber-500" />
                                                        <span className="font-mono text-sm">{folder.name}</span>
                                                    </button>
                                                ))}
                                                {repoFolders.filter(f => f.type === 'dir').length === 0 && (
                                                    <p className="p-3 text-sm text-[var(--m3e-on-surface-variant)] text-center">No folders found in root</p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Folder Preview */}
                                {folderPreview && (
                                    <div className={`rounded-xl p-4 ${folderPreview.can_build ? 'bg-[var(--m3e-secondary-container)]' : 'bg-[var(--m3e-error-container)]'}`}>
                                        <div className="mb-2 flex items-center gap-2">
                                            {folderPreview.can_build ? (
                                                <Icon name="check_circle" className="text-[20px] text-[var(--m3e-on-secondary-container)]" />
                                            ) : (
                                                <Icon name="error" className="text-[20px] text-[var(--m3e-on-error-container)]" />
                                            )}
                                            <span className={`font-medium ${folderPreview.can_build ? 'text-[var(--m3e-on-secondary-container)]' : 'text-[var(--m3e-on-error-container)]'}`}>
                                                {folderPreview.has_compose ? '🧩 Docker Compose Pack' : folderPreview.has_dockerfile ? '📦 Single Image' : 'No build files found'}
                                            </span>
                                        </div>
                                        <p className="text-sm text-[var(--m3e-on-surface-variant)]">
                                            Files: {folderPreview.files.slice(0, 5).join(', ')}{folderPreview.files.length > 5 && '...'}
                                        </p>
                                    </div>
                                )}

                                {/* Image Name & Build Button */}
                                {folderPreview?.can_build && (
                                    <div className="grid gap-4 md:grid-cols-2">
                                        <div>
                                            <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-1">Image/Pack Name</label>
                                            <Input
                                                value={buildName}
                                                onChange={(e) => setBuildName(e.target.value)}
                                                placeholder="e.g., web-challenge, multi-service-ctf"
                                            />
                                        </div>
                                        <div className="flex items-end">
                                            <M3eButton
                                                variant="filled"
                                                onClick={buildFromGithub}
                                                disabled={!buildName.trim() || buildProgress !== 'idle'}
                                            >
                                                {buildProgress === 'building' ? (
                                                    <>
                                                        <InlineLoading className="mr-2" />
                                                        Building...
                                                    </>
                                                ) : (
                                                    <>
                                                        <Icon name="dns" slot="icon" className="text-[16px]" />
                                                        Build from GitHub
                                                    </>
                                                )}
                                            </M3eButton>
                                        </div>
                                    </div>
                                )}

                                {/* Build Logs */}
                                {buildLogs.length > 0 && (
                                    <div className="max-h-40 overflow-y-auto rounded-xl bg-[var(--app-surface-2)] p-4 font-mono text-sm text-[var(--m3e-on-surface-variant)]">
                                        {buildLogs.map((log, i) => (
                                            <div key={i}>{log}</div>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}
                </div>
            </M3eCard>

            {/* Image Library */}
            <M3eCard variant="outlined" className="m3e-card-tonal">
                <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--m3e-secondary-container)]">
                            {imagesTab === 'images' ? (
                                <Icon name="inventory_2" className="text-[20px] text-[var(--m3e-on-secondary-container)]" />
                            ) : (
                                <Icon name="layers" className="text-[20px] text-[var(--m3e-on-secondary-container)]" />
                            )}
                        </div>
                        <div>
                            <h2 className="font-semibold text-[var(--m3e-on-surface)]">
                                {imagesTab === 'images' ? 'Your Images' : 'Your Challenge Packs'}
                            </h2>
                            <div className="flex items-center gap-2">
                                <p className="text-sm text-[var(--m3e-on-surface-variant)]">
                                    {imagesTab === 'images' ? `${images.length} images` : `${challengePacks.length} packs`}
                                </p>
                                {imagesTab === 'images' && orphanCount > 0 && (
                                    <span className="text-xs text-amber-600 font-medium">
                                        ({orphanCount} orphaned)
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex gap-2 items-center">
                        {/* Tab Switcher */}
                        <div className="mr-2 flex gap-1 rounded-full bg-[var(--app-surface-2)] p-1">
                            <button
                                onClick={() => setImagesTab('images')}
                                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors ${imagesTab === 'images' ? 'bg-[var(--m3e-surface)] font-semibold text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                                    }`}
                            >
                                <Icon name="inventory_2" className="text-[14px]" />
                                Images
                            </button>
                            <button
                                onClick={() => setImagesTab('packs')}
                                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors ${imagesTab === 'packs' ? 'bg-[var(--m3e-surface)] font-semibold text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                                    }`}
                            >
                                <Icon name="layers" className="text-[14px]" />
                                Packs ({challengePacks.length})
                            </button>
                        </div>
                        {imagesTab === 'images' && orphanCount > 0 && (
                            <M3eButton variant="outlined" onClick={cleanupOrphans} disabled={loading}>
                                <Icon name="delete_sweep" slot="icon" className="text-[16px]" />
                                Clean {orphanCount} Orphan{orphanCount > 1 ? 's' : ''}
                            </M3eButton>
                        )}
                        <M3eButton variant="outlined" onClick={fetchImages} disabled={loading}>
                            {loading ? <span slot="icon"><InlineLoading /></span> : <Icon name="refresh" slot="icon" className="text-[16px]" />}
                            Refresh
                        </M3eButton>
                    </div>
                </div>


                {/* Images Tab Content */}
                {imagesTab === 'images' && (
                    <>
                        {loading ? (
                            <div className="text-center py-12 text-[var(--m3e-on-surface-variant)]">
                                <Loading label="Loading images..." size={32} />
                            </div>
                        ) : images.length === 0 ? (
                            <div className="text-center py-12">
                                <Icon name="package_2" className="mx-auto mb-3 text-[48px] text-[var(--m3e-on-surface-variant)]" />
                                <p className="text-[var(--m3e-on-surface-variant)]">No images in your registry yet</p>
                                <p className="text-sm text-[var(--m3e-on-surface-variant)] mt-1">Build your first image above</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {images.map((img, idx) => (
                                    <div key={idx} className={`flex items-center justify-between p-4 rounded-xl transition-colors ${img.warning ? 'bg-amber-50 border border-amber-200' :
                                        img.in_use ? 'bg-emerald-50 border border-emerald-200' :
                                            'bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-1)]'
                                        }`}>
                                        <div className="flex items-center gap-4">
                                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${img.warning ? 'bg-amber-100' :
                                                img.in_use ? 'bg-emerald-100' :
                                                    'bg-[var(--app-surface-3)]'
                                                }`}>
                                                <Icon name="inventory_2" className={`text-[20px] ${img.warning ? 'text-amber-600' :
                                                    img.in_use ? 'text-emerald-600' :
                                                        'text-[var(--m3e-on-surface-variant)]'
                                                    }`} />
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <p className="font-medium text-[var(--m3e-on-surface)]">
                                                        {img.in_use && img.used_by ? img.used_by : img.label}
                                                    </p>
                                                    {img.in_use && (
                                                        <Badge variant="outline" className="bg-emerald-100 text-emerald-700 border-emerald-200 text-[10px]">
                                                            In Use
                                                        </Badge>
                                                    )}
                                                    {img.source === 'ghcr' && (
                                                        <Badge className="bg-[var(--app-surface-1)] text-[10px] text-[var(--m3e-on-surface-variant)]">
                                                            GHCR
                                                        </Badge>
                                                    )}
                                                    {img.warning && (
                                                        <Badge variant="outline" className="bg-amber-100 text-amber-700 border-amber-200 text-[10px]">
                                                            ⚠️ {img.warning}
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="text-xs text-[var(--m3e-on-surface-variant)] font-mono">{img.image}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            {img.created_at && (
                                                <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                                                    {new Date(img.created_at).toLocaleDateString()}
                                                </span>
                                            )}
                                            <M3eButton
                                                variant="text"
                                                onClick={() => deleteImage(img.image)}
                                                className="text-[var(--m3e-error)]"
                                            >
                                                <Icon name="delete" slot="icon" className="text-[16px]" />
                                            </M3eButton>
                                        </div>
                                    </div>

                                ))}
                            </div>
                        )}
                    </>
                )}

                {/* Packs Tab Content */}
                {imagesTab === 'packs' && (
                    <>
                        {loading ? (
                            <div className="text-center py-12 text-[var(--m3e-on-surface-variant)]">
                                <Loading label="Loading packs..." size={32} />
                            </div>
                        ) : challengePacks.length === 0 ? (
                            <div className="text-center py-12">
                                <Icon name="layers" className="mx-auto mb-3 text-[48px] text-[var(--m3e-on-surface-variant)]" />
                                <p className="text-[var(--m3e-on-surface-variant)]">No challenge packs yet</p>
                                <p className="text-sm text-[var(--m3e-on-surface-variant)] mt-1">Build a docker-compose.yml based challenge above</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {challengePacks.map((pack) => (
                                    <div key={pack.id} className="rounded-xl bg-[var(--app-surface-2)] p-4">
                                        <div className="flex items-start justify-between">
                                            <div>
                                                <div className="flex items-center gap-2 mb-2">
                                                    <span className="text-lg">🧩</span>
                                                    <h4 className="font-semibold text-[var(--m3e-on-surface)]">{pack.display_name}</h4>
                                                    <Badge className="bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]">
                                                        {pack.images.length} container{pack.images.length !== 1 ? 's' : ''}
                                                    </Badge>
                                                </div>
                                                <p className="text-xs text-[var(--m3e-on-surface-variant)] font-mono mb-3">{pack.pack_name}</p>

                                                {/* Container list */}
                                                <div className="flex flex-wrap gap-2">
                                                    {pack.images.map((img, i) => (
                                                        <div key={i} className="rounded-lg bg-[var(--app-surface-1)] px-3 py-1.5 text-xs">
                                                            <span className="font-medium text-[var(--m3e-on-surface)]">{img.name}</span>
                                                            {img.ports.length > 0 && (
                                                                <span className="text-[var(--m3e-on-surface-variant)] ml-2">
                                                                    :{img.ports.join(', :')}
                                                                </span>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className="text-right flex flex-col items-end gap-2">
                                                <div className="flex items-center gap-2 text-sm text-[var(--m3e-on-surface-variant)]">
                                                    <span>{pack.combined_ports.length} port{pack.combined_ports.length !== 1 ? 's' : ''}</span>
                                                </div>
                                                {pack.created_at && (
                                                    <span className="text-xs text-[var(--m3e-on-surface-variant)]">
                                                        {new Date(pack.created_at).toLocaleDateString()}
                                                    </span>
                                                )}
                                                <button
                                                    onClick={() => deletePack(pack.id, pack.display_name)}
                                                    className="mt-1 p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                    title="Delete pack"
                                                >
                                                    <Icon name="delete" className="text-[16px]" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
                </div>
            </M3eCard>

            {/* Dockerfile/Compose Viewer Modal */}
            {
                showFileModal && zipPreview && (
                    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-8">
                        <div className="bg-[var(--m3e-surface)] rounded-2xl w-full max-w-3xl max-h-[80vh] overflow-hidden flex flex-col shadow-2xl">
                            {/* Header */}
                            <div className="bg-[var(--app-surface-2)] px-6 py-4 flex items-center justify-between border-b border-[var(--m3e-outline-variant)]/40">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--app-surface-3)]">
                                        <Icon name={showFileModal === 'dockerfile' ? 'description' : 'layers'} className="text-[16px] text-[var(--m3e-primary)]" />
                                    </div>
                                    <div>
                                        <h3 className="font-semibold text-[var(--m3e-on-surface)]">
                                            {showFileModal === 'dockerfile' ? 'Dockerfile' : 'docker-compose.yml'}
                                        </h3>
                                        <p className="text-xs text-[var(--m3e-on-surface-variant)]">View contents for verification</p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setShowFileModal(null)}
                                    className="p-2 hover:bg-[var(--app-surface-3)] rounded-lg text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] transition-colors"
                                >
                                    <Icon name="close" className="text-[20px]" />
                                </button>
                            </div>

                            {/* Content */}
                            <div className="flex-1 overflow-auto bg-[var(--app-surface-2)] p-4">
                                <div className="font-mono text-sm">
                                    {(showFileModal === 'dockerfile'
                                        ? zipPreview.dockerfile_content
                                        : zipPreview.docker_compose_content
                                    )?.split('\n').map((line, i) => (
                                        <div key={i} className="flex rounded px-2 -mx-2 hover:bg-[var(--app-surface-1)]">
                                            <span className="w-10 text-[var(--m3e-on-surface-variant)] text-right mr-4 select-none flex-shrink-0">
                                                {i + 1}
                                            </span>
                                            <span className={
                                                showFileModal === 'dockerfile' ? (
                                                    line.startsWith('FROM') ? 'text-purple-700' :
                                                        line.startsWith('RUN') ? 'text-green-700' :
                                                            line.startsWith('COPY') || line.startsWith('ADD') ? 'text-blue-700' :
                                                                line.startsWith('EXPOSE') ? 'text-yellow-700 font-bold' :
                                                                    line.startsWith('CMD') || line.startsWith('ENTRYPOINT') ? 'text-orange-700' :
                                                                        line.startsWith('ENV') ? 'text-cyan-700' :
                                                                            line.startsWith('WORKDIR') ? 'text-pink-700' :
                                                                                line.startsWith('#') ? 'text-[var(--m3e-on-surface-variant)] italic' :
                                                                                    'text-[var(--m3e-on-surface)]'
                                                ) : (
                                                    // YAML syntax highlighting for docker-compose
                                                    line.match(/^\s*#/) ? 'text-[var(--m3e-on-surface-variant)] italic' :
                                                        line.match(/^\s*[a-z_]+:/) ? 'text-cyan-700' :
                                                            line.match(/^\s*-\s/) ? 'text-yellow-700' :
                                                                line.match(/:\s*$/) ? 'text-purple-700' :
                                                                    'text-[var(--m3e-on-surface)]'
                                                )
                                            }>
                                                {line || '\u00A0'}
                                            </span>
                                        </div>
                                    )) || (
                                            <div className="text-center text-[var(--m3e-on-surface-variant)] py-8">
                                                No content available
                                            </div>
                                        )}
                                </div>
                            </div>

                            {/* Footer */}
                            <div className="bg-[var(--app-surface-2)] px-6 py-3 flex items-center justify-between border-t border-[var(--m3e-outline-variant)]/40">
                                <div className="text-xs text-[var(--m3e-on-surface-variant)]">
                                    {showFileModal === 'dockerfile' && zipPreview.detected_ports.length > 0 ? (
                                        <span className="flex items-center gap-2">
                                            <span className="w-2 h-2 bg-emerald-500 rounded-full"></span>
                                            Detected ports: <strong className="text-[var(--m3e-on-surface)]">{zipPreview.detected_ports.join(', ')}</strong>
                                        </span>
                                    ) : showFileModal === 'dockerfile' ? (
                                        <span className="text-amber-600">No EXPOSE statements found</span>
                                    ) : null}
                                </div>
                                <M3eButton variant="filled" onClick={() => setShowFileModal(null)}>
                                    Close
                                </M3eButton>
                            </div>
                        </div>
                    </div>
                )
            }
        </div >
    );
};

export default AdminImageRegistry;
