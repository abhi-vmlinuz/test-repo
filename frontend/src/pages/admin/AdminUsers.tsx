import { useState, useEffect } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import { Search, Ban, RotateCcw, Crown, UserCog, X, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import Icon from '@/components/Icon';
import { M3eBadge } from '@m3e/react/badge';
import { M3eButton } from '@m3e/react/button';
import { M3eDialog } from '@m3e/react/dialog';
import { M3eIconButton } from '@m3e/react/icon-button';

const badgeStyle = (bg: string, fg: string): CSSProperties => ({
    '--m3e-badge-container-color': bg,
    '--m3e-badge-color': fg,
} as CSSProperties);

const AdminUsers = ({ user: currentAdmin }) => {
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedUser, setSelectedUser] = useState(null);
    const [showUserDetail, setShowUserDetail] = useState(false);
    const [openDropdown, setOpenDropdown] = useState(null); // Track which dropdown is open

    useEffect(() => {
        fetchUsers();
    }, []);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (!e.target.closest('.dropdown-container')) {
                setOpenDropdown(null);
            }
        };
        document.addEventListener('click', handleClickOutside);
        return () => document.removeEventListener('click', handleClickOutside);
    }, []);

    const fetchUsers = async () => {
        try {
            const response = await axios.get(`${API}/admin/users`);
            setUsers(response.data);
        } catch (error) {
            toast.error('Failed to load users');
        } finally {
            setLoading(false);
        }
    };

    const filteredUsers = users.filter(u =>
        u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.email.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const getRoleBadge = (role) => {
        switch (role) {
            case 'superadmin':
                return <M3eBadge style={badgeStyle('#F3E8FF', '#5B21B6')}>Superadmin</M3eBadge>;
            case 'admin':
                return <M3eBadge style={badgeStyle('#E0E7FF', '#3730A3')}>Admin</M3eBadge>;
            default:
                return <M3eBadge style={badgeStyle('#F1F3F1', '#4A534A')}>User</M3eBadge>;
        }
    };

    const handleBanToggle = async (targetUser) => {
        setOpenDropdown(null);
        const action = targetUser.is_banned ? 'unban' : 'ban';
        if (!confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} user "${targetUser.username}"?`)) {
            return;
        }
        try {
            await axios.put(`${API}/admin/users/${targetUser.id}`, {
                is_banned: !targetUser.is_banned
            });
            toast.success(`User ${action}ned`);
            fetchUsers();
        } catch (error) {
            toast.error(`Failed to ${action} user`);
        }
    };

    const handleResetProgress = async (targetUser) => {
        setOpenDropdown(null);
        if (!confirm(`Reset all progress for "${targetUser.username}"? This cannot be undone.`)) {
            return;
        }
        try {
            await axios.post(`${API}/admin/users/${targetUser.id}/reset-progress`);
            toast.success('Progress reset');
            fetchUsers();
            if (selectedUser?.id === targetUser.id) {
                viewUserDetail(targetUser.id);
            }
        } catch (error) {
            toast.error('Failed to reset progress');
        }
    };

    const handleRoleChange = async (targetUser, newRole) => {
        setOpenDropdown(null);
        if (currentAdmin?.role !== 'superadmin') {
            toast.error('Only superadmin can change roles');
            return;
        }
        try {
            await axios.put(`${API}/admin/users/${targetUser.id}`, {
                role: newRole
            });
            toast.success(`Role updated to ${newRole}`);
            fetchUsers();
        } catch (error) {
            toast.error(error.response?.data?.detail || 'Failed to update role');
        }
    };

    const handleDeleteUser = async (targetUser) => {
        setOpenDropdown(null);
        if (!confirm(`Are you sure you want to PERMANENTLY DELETE user "${targetUser.username}"? This action cannot be undone.`)) {
            return;
        }

        // Double confirmation for safety
        const verification = prompt(`To confirm deletion, type "${targetUser.username}" below:`);
        if (verification !== targetUser.username) {
            if (verification) toast.error("Verification failed. User was not deleted.");
            return;
        }

        try {
            await axios.delete(`${API}/admin/users/${targetUser.id}`);
            toast.success('User deleted successfully');
            fetchUsers();
            if (selectedUser?.id === targetUser.id) {
                setShowUserDetail(false);
                setSelectedUser(null);
            }
        } catch (error) {
            toast.error(error.response?.data?.detail || 'Failed to delete user');
        }
    };

    const viewUserDetail = async (userId) => {
        try {
            const response = await axios.get(`${API}/admin/users/${userId}`);
            setSelectedUser(response.data);
            setShowUserDetail(true);
        } catch (error) {
            toast.error('Failed to load user details');
        }
    };

    const toggleDropdown = (userId, e) => {
        e.stopPropagation();
        setOpenDropdown(openDropdown === userId ? null : userId);
    };

    if (loading) {
        return (
            <div className="p-8">
                <div className="animate-pulse space-y-4">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="h-16 bg-gray-200 rounded-xl" />
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="p-8">
            {/* Header */}
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-3xl font-bold text-[var(--m3e-on-surface)]">Users</h1>
                    <p className="mt-1 text-[var(--m3e-on-surface-variant)]">{users.length} registered users</p>
                </div>
            </div>

            {/* Search */}
            <div className="relative mb-6">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--m3e-on-surface-variant)]" />
                <Input
                    type="text"
                    placeholder="Search by username or email..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-12"
                />
            </div>

            {/* Users Table */}
            <div className="overflow-visible rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]">
                <table className="w-full">
                    <thead className="border-b border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface-container-low)]">
                        <tr>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">User</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Role</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Score</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Status</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Joined</th>
                            <th className="text-right px-6 py-4 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredUsers.map(u => (
                            <tr key={u.id} className="border-b border-[var(--m3e-outline-variant)]/50 last:border-0 hover:bg-[var(--m3e-surface-container-low)]">
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--m3e-secondary-container)] font-bold text-[var(--m3e-on-secondary-container)]">
                                            {u.username.substring(0, 2).toUpperCase()}
                                        </div>
                                        <div>
                                            <p className="font-medium text-[var(--m3e-on-surface)]">{u.username}</p>
                                            <p className="text-xs text-[var(--m3e-on-surface-variant)]">{u.email}</p>
                                        </div>
                                    </div>
                                </td>
                                <td className="px-6 py-4">
                                    {getRoleBadge(u.role || 'user')}
                                </td>
                                <td className="px-6 py-4 font-mono font-bold text-[var(--m3e-on-surface)]">{u.score || 0}</td>
                                <td className="px-6 py-4">
                                    {u.is_banned ? (
                                        <M3eBadge style={badgeStyle('#FFDAD6', '#8C1D18')}>Banned</M3eBadge>
                                    ) : (
                                        <M3eBadge style={badgeStyle('#D7F5DC', '#0A5220')}>Active</M3eBadge>
                                    )}
                                </td>
                                <td className="px-6 py-4 text-sm text-[var(--m3e-on-surface-variant)]">
                                    {u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}
                                </td>
                                <td className="px-6 py-4">
                                    <div className="flex items-center justify-end gap-1">
                                        <M3eButton variant="text" onClick={() => viewUserDetail(u.id)}>
                                            View
                                        </M3eButton>
                                        <div className="relative dropdown-container">
                                            <M3eIconButton
                                                variant="standard"
                                                onClick={(e) => toggleDropdown(u.id, e)}
                                                aria-label={`Actions for ${u.username}`}
                                                selected={openDropdown === u.id}
                                            >
                                                <Icon name="more_vert" className="text-[20px]" />
                                            </M3eIconButton>
                                            {openDropdown === u.id && (
                                                <div className="absolute right-0 top-full mt-1 z-50 w-52 rounded-xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface-container)] py-2 shadow-lg">
                                                    <button
                                                        onClick={() => handleBanToggle(u)}
                                                        className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-[var(--m3e-on-surface)] hover:bg-[var(--m3e-surface-container-high)]"
                                                    >
                                                        <Ban className="w-4 h-4" />
                                                        {u.is_banned ? 'Unban User' : 'Ban User'}
                                                    </button>
                                                    <button
                                                        onClick={() => handleResetProgress(u)}
                                                        className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-[var(--m3e-error)] hover:bg-[var(--m3e-error-container)]/40"
                                                    >
                                                        <RotateCcw className="w-4 h-4" />
                                                        Reset Progress
                                                    </button>
                                                    {currentAdmin?.role === 'superadmin' && u.role !== 'superadmin' && (
                                                        <>
                                                            <hr className="my-2 border-[var(--m3e-outline-variant)]" />
                                                            <button
                                                                onClick={() => handleRoleChange(u, u.role === 'admin' ? 'user' : 'admin')}
                                                                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-[var(--m3e-on-surface)] hover:bg-[var(--m3e-surface-container-high)]"
                                                            >
                                                                <UserCog className="w-4 h-4" />
                                                                {u.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
                                                            </button>
                                                        </>
                                                    )}

                                                    {/* Delete Option - Restricted */}
                                                    {(currentAdmin?.role === 'superadmin' || u.role === 'user') && u.role !== 'superadmin' && (
                                                        <>
                                                            <hr className="my-2 border-[var(--m3e-outline-variant)]" />
                                                            <button
                                                                onClick={() => handleDeleteUser(u)}
                                                                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm font-medium text-[var(--m3e-error)] hover:bg-[var(--m3e-error-container)]/40"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                                Delete User
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {filteredUsers.length === 0 && (
                    <div className="text-center py-12 text-gray-400">
                        No users found
                    </div>
                )}
            </div>

            {/* User Detail Modal */}
            <M3eDialog
                open={showUserDetail && !!selectedUser}
                onClosed={() => setShowUserDetail(false)}
                style={{
                    '--m3e-dialog-min-width': 'min(640px, 94vw)',
                    '--m3e-dialog-max-width': 'min(640px, 94vw)',
                    '--m3e-dialog-max-height': '85vh',
                    '--m3e-dialog-container-color': '#FAF7FD',
                    '--m3e-dialog-header-container-color': '#FAF7FD',
                    '--m3e-dialog-shape': '28px',
                } as CSSProperties}
            >
                {selectedUser && (
                    <>
                        <div slot="header" className="flex items-center gap-4">
                            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--m3e-secondary-container)] font-bold text-[var(--m3e-on-secondary-container)]">
                                {selectedUser.username.substring(0, 2).toUpperCase()}
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-[var(--m3e-on-surface)]">{selectedUser.username}</h2>
                                <p className="text-sm text-[var(--m3e-on-surface-variant)]">{selectedUser.email}</p>
                            </div>
                        </div>

                        <div className="space-y-6 py-2">
                            {/* Stats */}
                            <div className="grid grid-cols-3 gap-4">
                                <div className="rounded-2xl bg-[var(--m3e-surface-container-low)] p-4 text-center">
                                    <p className="text-2xl font-bold text-[var(--m3e-on-surface)]">{selectedUser.score || 0}</p>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Total Score</p>
                                </div>
                                <div className="rounded-2xl bg-[var(--m3e-surface-container-low)] p-4 text-center">
                                    <p className="text-2xl font-bold text-[var(--m3e-on-surface)]">{selectedUser.solved_challenges?.length || 0}</p>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Solved</p>
                                </div>
                                <div className="rounded-2xl bg-[var(--m3e-surface-container-low)] p-4 text-center">
                                    <p className="text-2xl font-bold capitalize text-[var(--m3e-on-surface)]">{selectedUser.role || 'user'}</p>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Role</p>
                                </div>
                            </div>

                            {/* Solved Challenges */}
                            <div>
                                <h3 className="mb-4 font-semibold text-[var(--m3e-on-surface)]">Solved Challenges</h3>
                                {selectedUser.solved_challenges?.length > 0 ? (
                                    <div className="space-y-2">
                                        {selectedUser.solved_challenges.map((progress, idx) => (
                                            <div key={idx} className="flex items-center justify-between rounded-lg bg-[var(--m3e-surface-container-low)] px-4 py-2">
                                                <span className="text-[var(--m3e-on-surface)]">{progress.challenge_title}</span>
                                                <span className="font-mono text-sm text-[var(--m3e-on-surface-variant)]">+{progress.score_earned} pts</span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="py-8 text-center text-[var(--m3e-on-surface-variant)]">No challenges solved yet</p>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </M3eDialog>
        </div >
    );
};

export default AdminUsers;
