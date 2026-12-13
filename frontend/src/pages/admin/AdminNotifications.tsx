import { useState, useEffect } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import { InlineLoading } from '@/components/Loading';
import {
    Bell, Send, Users, User, Search, X, Check, MessageCircle,
    Megaphone, Clock, ChevronDown, Trash2, Loader2
} from '@/components/MaterialIcons';
import { Button } from '@/components/M3eCompat';
import { Input } from '@/components/M3eCompat';
import { Badge } from '@/components/M3eCompat';
import type { CSSProperties } from 'react';
import SymbolIcon from '@/components/Icon';
import { M3eBadge } from '@m3e/react/badge';
import { M3eButton } from '@m3e/react/button';
import { M3eDialog } from '@m3e/react/dialog';
import { M3eIconButton } from '@m3e/react/icon-button';

const dialogSurface = {
    '--m3e-dialog-min-width': 'min(560px, 94vw)',
    '--m3e-dialog-max-width': 'min(560px, 94vw)',
    '--m3e-dialog-max-height': '90vh',
    '--m3e-dialog-container-color': '#FAF7FD',
    '--m3e-dialog-header-container-color': '#FAF7FD',
    '--m3e-dialog-shape': '28px',
} as CSSProperties;

const AdminNotifications = ({ user }) => {
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreateModal, setShowCreateModal] = useState(false);

    // Form state
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [type, setType] = useState('announcement');
    const [targetType, setTargetType] = useState('all');
    const [selectedUsers, setSelectedUsers] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [sending, setSending] = useState(false);
    const [searching, setSearching] = useState(false);
    const [searchFocused, setSearchFocused] = useState(false);

    useEffect(() => {
        fetchNotifications();
    }, []);

    const fetchNotifications = async () => {
        try {
            const response = await axios.get(`${API}/admin/notifications`);
            setNotifications(response.data || []);
        } catch (error) {
            console.log('Failed to fetch notifications');
        } finally {
            setLoading(false);
        }
    };

    const searchUsers = async (query) => {
        setSearchQuery(query);
        setSearching(true);
        try {
            // Always search - even with empty query to show initial users
            const response = await axios.get(`${API}/admin/users/search?q=${encodeURIComponent(query)}`);
            // Filter out already selected users
            const filtered = (response.data || []).filter(
                u => !selectedUsers.find(s => s.id === u.id)
            );
            setSearchResults(filtered);
        } catch (error) {
            console.log('Search failed', error);
            setSearchResults([]);
        } finally {
            setSearching(false);
        }
    };

    // Load initial users when search field is focused
    const handleSearchFocus = () => {
        setSearchFocused(true);
        if (searchResults.length === 0) {
            searchUsers('');
        }
    };

    const addUser = (selectedUser) => {
        setSelectedUsers([...selectedUsers, selectedUser]);
        setSearchQuery('');
        setSearchResults(searchResults.filter(u => u.id !== selectedUser.id));
    };

    const removeUser = (userId) => {
        setSelectedUsers(selectedUsers.filter(u => u.id !== userId));
    };

    const sendNotification = async () => {
        if (!title.trim() || !message.trim()) {
            toast.error('Please fill in title and message');
            return;
        }

        if (targetType === 'specific' && selectedUsers.length === 0) {
            toast.error('Please select at least one user');
            return;
        }

        setSending(true);
        try {
            await axios.post(`${API}/admin/notifications`, {
                title,
                message,
                type,
                target_type: targetType,
                target_user_ids: targetType === 'specific' ? selectedUsers.map(u => u.id) : null
            });
            toast.success('Notification sent successfully!');
            setShowCreateModal(false);
            resetForm();
            fetchNotifications();
        } catch (error) {
            toast.error('Failed to send notification');
        } finally {
            setSending(false);
        }
    };

    const resetForm = () => {
        setTitle('');
        setMessage('');
        setType('announcement');
        setTargetType('all');
        setSelectedUsers([]);
        setSearchQuery('');
        setSearchResults([]);
        setSearchFocused(false);
    };

    if (loading) {
        return (
            <div className="p-8">
                <div className="animate-pulse space-y-6">
                    <div className="h-8 bg-[var(--app-surface-3)] rounded w-48" />
                    <div className="h-64 bg-[var(--app-surface-3)] rounded-2xl" />
                </div>
            </div>
        );
    }

    return (
        <div className="p-8">
            {/* Header */}
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-3xl font-bold text-[var(--m3e-on-surface)]">Notifications</h1>
                    <p className="mt-1 text-[var(--m3e-on-surface-variant)]">Send announcements and messages to users</p>
                </div>
                <M3eButton variant="filled" onClick={() => setShowCreateModal(true)}>
                    Send Notification
                </M3eButton>
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-1 gap-6 mb-8 sm:grid-cols-2">
                <div
                    onClick={() => { setShowCreateModal(true); setTargetType('all'); setType('announcement'); }}
                    className="cursor-pointer rounded-3xl bg-[var(--m3e-primary-container)] p-6 text-[var(--m3e-on-primary-container)] transition-shadow hover:shadow-lg"
                >
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--m3e-primary)]/15">
                        <Megaphone className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-semibold mb-1">Broadcast Announcement</h3>
                    <p className="text-sm opacity-80">Send a message to all users at once</p>
                </div>

                <div
                    onClick={() => { setShowCreateModal(true); setTargetType('specific'); setType('message'); }}
                    className="cursor-pointer rounded-3xl bg-[var(--m3e-secondary-container)] p-6 text-[var(--m3e-on-secondary-container)] transition-shadow hover:shadow-lg"
                >
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--m3e-secondary)]/15">
                        <MessageCircle className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-semibold mb-1">Direct Message</h3>
                    <p className="text-sm opacity-80">Send a message to specific users</p>
                </div>
            </div>

            {/* Sent Notifications */}
            <div className="rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]">
                <div className="border-b border-[var(--m3e-outline-variant)] p-6">
                    <h2 className="text-lg font-semibold text-[var(--m3e-on-surface)]">Sent Notifications</h2>
                </div>

                {notifications.length > 0 ? (
                    <div className="divide-y divide-[var(--m3e-outline-variant)]/50">
                        {notifications.map((notif) => (
                            <div key={notif._id} className="p-6 hover:bg-[var(--m3e-surface-container-low)]">
                                <div className="flex items-start gap-4">
                                    <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${notif.type === 'announcement' ? 'bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]' : 'bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]'
                                        }`}>
                                        {notif.type === 'announcement' ? (
                                            <Megaphone className="w-5 h-5" />
                                        ) : (
                                            <MessageCircle className="w-5 h-5" />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <h3 className="font-medium text-[var(--m3e-on-surface)]">{notif.title}</h3>
                                            <M3eBadge>{notif.target_type === 'all' ? 'All Users' : 'Specific Users'}</M3eBadge>
                                        </div>
                                        <p className="line-clamp-2 text-sm text-[var(--m3e-on-surface-variant)]">{notif.message}</p>
                                        <div className="mt-2 flex items-center gap-4 text-xs text-[var(--m3e-on-surface-variant)]">
                                            <span className="flex items-center gap-1">
                                                <Users className="w-3 h-3" />
                                                {notif.recipient_count} recipients
                                            </span>
                                            <span className="flex items-center gap-1">
                                                <Check className="w-3 h-3" />
                                                {notif.read_count} read
                                            </span>
                                            <span className="flex items-center gap-1">
                                                <Clock className="w-3 h-3" />
                                                {new Date(notif.created_at).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="p-12 text-center">
                        <Bell className="mx-auto mb-4 w-12 h-12 text-[var(--m3e-on-surface-variant)]/40" />
                        <p className="text-[var(--m3e-on-surface-variant)]">No notifications sent yet</p>
                        <p className="mt-1 text-sm text-[var(--m3e-on-surface-variant)]">Click "Send Notification" to get started</p>
                    </div>
                )}
            </div>

            {/* Create Notification Modal */}
            <M3eDialog
                open={showCreateModal}
                onClosed={() => { setShowCreateModal(false); resetForm(); }}
                style={dialogSurface}
            >
                <span slot="header" className="text-xl font-bold">Send Notification</span>

                <div className="m3e-form-fields p-1 space-y-6">
                            {/* Type Selection */}
                            <div>
                                <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Type</label>
                                <div className="flex gap-3">
                                    <button
                                        onClick={() => setType('announcement')}
                                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl p-3 transition-all ${type === 'announcement'
                                            ? 'border-2 border-[var(--m3e-primary)] bg-[var(--m3e-primary-container)] font-semibold text-[var(--m3e-on-primary-container)]'
                                            : 'border border-[var(--m3e-outline-variant)] hover:bg-[var(--m3e-surface-container-high)]'
                                            }`}
                                    >
                                        <Megaphone className="w-4 h-4" />
                                        Announcement
                                    </button>
                                    <button
                                        onClick={() => setType('message')}
                                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl p-3 transition-all ${type === 'message'
                                            ? 'border-2 border-[var(--m3e-primary)] bg-[var(--m3e-primary-container)] font-semibold text-[var(--m3e-on-primary-container)]'
                                            : 'border border-[var(--m3e-outline-variant)] hover:bg-[var(--m3e-surface-container-high)]'
                                            }`}
                                    >
                                        <MessageCircle className="w-4 h-4" />
                                        Message
                                    </button>
                                </div>
                            </div>

                            {/* Target Selection */}
                            <div>
                                <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Recipients</label>
                                <div className="flex gap-3">
                                    <button
                                        onClick={() => setTargetType('all')}
                                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl p-3 transition-all ${targetType === 'all'
                                            ? 'border-2 border-[var(--m3e-primary)] bg-[var(--m3e-primary-container)] font-semibold text-[var(--m3e-on-primary-container)]'
                                            : 'border border-[var(--m3e-outline-variant)] hover:bg-[var(--m3e-surface-container-high)]'
                                            }`}
                                    >
                                        <Users className="w-4 h-4" />
                                        All Users
                                    </button>
                                    <button
                                        onClick={() => setTargetType('specific')}
                                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl p-3 transition-all ${targetType === 'specific'
                                            ? 'border-2 border-[var(--m3e-primary)] bg-[var(--m3e-primary-container)] font-semibold text-[var(--m3e-on-primary-container)]'
                                            : 'border border-[var(--m3e-outline-variant)] hover:bg-[var(--m3e-surface-container-high)]'
                                            }`}
                                    >
                                        <User className="w-4 h-4" />
                                        Specific Users
                                    </button>
                                </div>
                            </div>

                            {/* User Search (for specific users) */}
                            {targetType === 'specific' && (
                                <div>
                                    <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Search Users</label>
                                    <div className="relative">
                                        {searching ? (
                                            <InlineLoading className="absolute left-3 top-1/2 -translate-y-1/2" />
                                        ) : (
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--m3e-on-surface-variant)]" />
                                        )}
                                        <Input
                                            value={searchQuery}
                                            onChange={(e) => searchUsers(e.target.value)}
                                            onFocus={handleSearchFocus}
                                            placeholder="Click here to search users..."
                                            className="pl-10"
                                        />
                                    </div>

                                    {/* Search Results */}
                                    {searchResults.length > 0 && (
                                        <div className="mt-2 border border-[var(--m3e-outline-variant)]/40 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                                            {searchResults.map((resultUser) => (
                                                <div
                                                    key={resultUser.id}
                                                    onClick={() => addUser(resultUser)}
                                                    className="p-3 hover:bg-[var(--app-surface-1)] cursor-pointer flex items-center gap-3 border-b border-[var(--m3e-outline-variant)]/30 last:border-0"
                                                >
                                                    <div className="w-8 h-8 bg-[var(--app-surface-3)] rounded-full flex items-center justify-center text-xs font-bold text-[var(--m3e-on-surface-variant)]">
                                                        {resultUser.username.substring(0, 2).toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-medium text-[var(--m3e-on-surface)]">{resultUser.username}</p>
                                                        <p className="text-xs text-[var(--m3e-on-surface-variant)]">{resultUser.email}</p>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* No results message */}
                                    {searchFocused && !searching && searchResults.length === 0 && (
                                        <div className="mt-2 p-4 border border-[var(--m3e-outline-variant)]/40 rounded-xl text-center text-sm text-[var(--m3e-on-surface-variant)]">
                                            No users found
                                        </div>
                                    )}

                                    {/* Selected Users */}
                                    {selectedUsers.length > 0 && (
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {selectedUsers.map((user) => (
                                                <M3eBadge
                                                    key={user.id}
                                                    style={{ '--m3e-badge-container-color': '#ECE6F0', '--m3e-badge-color': '#1C1B1F' } as CSSProperties}
                                                >
                                                    <span className="flex items-center gap-1 pr-1">
                                                        {user.username}
                                                        <button
                                                            onClick={() => removeUser(user.id)}
                                                            className="rounded p-0.5 hover:bg-[var(--m3e-surface-container-high)]"
                                                        >
                                                            <X className="w-3 h-3" />
                                                        </button>
                                                    </span>
                                                </M3eBadge>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Title */}
                            <div>
                                <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Title</label>
                                <Input
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="Notification title..."
                                />
                            </div>

                            {/* Message */}
                            <div>
                                <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Message</label>
                                <textarea
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    placeholder="Write your message here..."
                                    className="w-full border border-[var(--m3e-outline-variant)]/40 rounded-xl p-3 text-sm h-32 resize-none focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                                />
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-3 border-t border-[var(--m3e-outline-variant)] pt-4">
                            <M3eButton
                                variant="text"
                                onClick={() => { setShowCreateModal(false); resetForm(); }}
                            >
                                Cancel
                            </M3eButton>
                            <M3eButton
                                variant="filled"
                                onClick={sendNotification}
                                disabled={sending}
                            >
                                {sending ? <InlineLoading /> : 'Send Notification'}
                            </M3eButton>
                        </div>
            </M3eDialog>
        </div>
    );
};

export default AdminNotifications;
