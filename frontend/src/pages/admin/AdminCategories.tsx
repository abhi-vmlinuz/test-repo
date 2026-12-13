import { useState, useEffect } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '../../App';
import SymbolIcon from '@/components/Icon';
import { Input } from '@/components/M3eCompat';
import { M3eButton } from '@m3e/react/button';
import { M3eDialog } from '@m3e/react/dialog';
import { M3eIconButton } from '@m3e/react/icon-button';

// Material Symbols (the M3E icon set) ligature names.
const AVAILABLE_ICONS = [
    'key', 'search', 'data_object', 'lightbulb', 'shield', 'lock',
    'code', 'database', 'dns', 'terminal', 'wifi', 'bug_report',
    'fingerprint', 'image', 'language', 'memory', 'bolt', 'category',
    'security', 'vpn_key', 'password', 'visibility', 'translate', 'hub',
];

/** True when the stored icon is a Material Symbols name, not a legacy emoji. */
const isSymbolName = (icon: string) => /^[a-z0-9_]+$/.test(icon ?? '');

const AdminCategories = () => {
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [editingCategory, setEditingCategory] = useState(null);
    const [formData, setFormData] = useState({
        name: '',
        description: '',
        icon: 'category',
        color: '#6366f1'
    });

    useEffect(() => {
        fetchCategories();
    }, []);

    const fetchCategories = async () => {
        try {
            const response = await axios.get(`${API}/admin/public-categories`);
            setCategories(response.data);
        } catch (error) {
            toast.error('Failed to load categories');
        } finally {
            setLoading(false);
        }
    };

    const openCreateModal = () => {
        setEditingCategory(null);
        setFormData({ name: '', description: '', icon: 'category', color: '#6366f1' });
        setShowModal(true);
    };

    const openEditModal = (category) => {
        setEditingCategory(category);
        setFormData({
            name: category.name,
            description: category.description,
            icon: category.icon,
            color: category.color || '#6366f1'
        });
        setShowModal(true);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            if (editingCategory) {
                await axios.put(`${API}/admin/public-categories/${editingCategory.id}`, formData);
                toast.success('Category updated');
            } else {
                await axios.post(`${API}/admin/public-categories`, formData);
                toast.success('Category created');
            }
            setShowModal(false);
            fetchCategories();
        } catch (error) {
            toast.error(error.response?.data?.detail || 'Failed to save category');
        }
    };

    const handleDelete = async (category) => {
        if (!confirm(`Delete "${category.name}"? Challenges in this category will not be deleted.`)) {
            return;
        }
        try {
            await axios.delete(`${API}/admin/public-categories/${category.id}`);
            toast.success('Category deleted');
            fetchCategories();
        } catch (error) {
            toast.error('Failed to delete category');
        }
    };

    if (loading) {
        return (
            <div className="p-8">
                <div className="animate-pulse space-y-4">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="h-20 bg-[var(--app-surface-3)] rounded-xl" />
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
                    <h1 className="text-3xl font-bold text-[var(--m3e-on-surface)]">Categories</h1>
                    <p className="text-[var(--m3e-on-surface-variant)] mt-1">{categories.length} categories total</p>
                </div>
                <M3eButton variant="filled" onClick={openCreateModal}>
                    New Category
                </M3eButton>
            </div>

            {/* Categories Grid */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {categories.map(category => (
                    <div
                        key={category.id}
                        className="rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] p-6 transition-shadow hover:shadow-lg"
                    >
                        <div className="flex items-start justify-between mb-4">
                            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--m3e-secondary-container)]">
                                {isSymbolName(category.icon) ? (
                                    <SymbolIcon name={category.icon} className="text-[22px] text-[var(--m3e-on-secondary-container)]" />
                                ) : (
                                    <span className="text-lg font-bold text-[var(--m3e-on-secondary-container)]">
                                        {category.icon.substring(0, 2)}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-1">
                                <M3eIconButton
                                    variant="standard"
                                    onClick={() => openEditModal(category)}
                                    aria-label={`Edit ${category.name}`}
                                >
                                    <SymbolIcon name="edit" className="text-[18px]" />
                                </M3eIconButton>
                                <M3eIconButton
                                    variant="standard"
                                    onClick={() => handleDelete(category)}
                                    aria-label={`Delete ${category.name}`}
                                >
                                    <SymbolIcon name="delete" className="text-[18px]" />
                                </M3eIconButton>
                            </div>
                        </div>
                        <h3 className="mb-2 font-semibold text-[var(--m3e-on-surface)]">{category.name}</h3>
                        <p className="line-clamp-2 text-sm text-[var(--m3e-on-surface-variant)]">{category.description}</p>
                        <div className="mt-4 border-t border-[var(--m3e-outline-variant)] pt-4">
                            <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                                Icon: <span className="font-mono text-[var(--m3e-on-surface)]">{category.icon}</span>
                            </p>
                        </div>
                    </div>
                ))}
            </div>

            {categories.length === 0 && (
                <div className="py-12 text-center text-[var(--m3e-on-surface-variant)]">
                    No categories yet. Create one to get started.
                </div>
            )}

            {/* Create/Edit Modal */}
            <M3eDialog
                open={showModal}
                onClosed={() => setShowModal(false)}
                style={{
                    '--m3e-dialog-min-width': 'min(480px, 94vw)',
                    '--m3e-dialog-max-width': 'min(480px, 94vw)',
                    '--m3e-dialog-max-height': '90vh',
                    '--m3e-dialog-container-color': '#FAF7FD',
                    '--m3e-dialog-header-container-color': '#FAF7FD',
                    '--m3e-dialog-shape': '28px',
                } as CSSProperties}
            >
                <span slot="header" className="text-xl font-bold">
                    {editingCategory ? 'Edit Category' : 'New Category'}
                </span>

                <form onSubmit={handleSubmit} className="m3e-form-fields p-1 space-y-6">
                            {/* Name */}
                            <div>
                                <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Name</label>
                                <Input
                                    type="text"
                                    value={formData.name}
                                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                    required
                                    placeholder="Web Exploitation"
                                />
                            </div>

                            {/* Description */}
                            <div>
                                <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Description</label>
                                <textarea
                                    value={formData.description}
                                    onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                                    required
                                    rows={3}
                                    className="w-full px-4 py-3 border border-[var(--m3e-outline-variant)]/40 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                                    placeholder="Web vulnerabilities and exploitation techniques"
                                />
                            </div>

                            {/* Icon */}
                            <div>
                                <label className="block text-sm font-medium text-[var(--m3e-on-surface)] mb-2">Icon</label>
                                <div className="flex items-center gap-3">
                                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--m3e-secondary-container)] text-[var(--m3e-on-secondary-container)]">
                                        {isSymbolName(formData.icon) ? (
                                            <SymbolIcon name={formData.icon} className="text-[22px]" />
                                        ) : (
                                            <span className="text-lg">{formData.icon}</span>
                                        )}
                                    </span>
                                    <select
                                        value={formData.icon}
                                        onChange={(e) => setFormData(prev => ({ ...prev, icon: e.target.value }))}
                                        className="w-full px-4 py-3 border border-[var(--m3e-outline-variant)]/40 rounded-xl focus:ring-2 focus:ring-indigo-500"
                                    >
                                        {!AVAILABLE_ICONS.includes(formData.icon) && (
                                            <option value={formData.icon}>{formData.icon} (current)</option>
                                        )}
                                        {AVAILABLE_ICONS.map(icon => (
                                            <option key={icon} value={icon}>{icon}</option>
                                        ))}
                                    </select>
                                </div>
                                <p className="text-xs text-[var(--m3e-on-surface-variant)] mt-1">
                                    Icons from the M3E Material Symbols set
                                </p>
                            </div>

                            {/* Submit */}
                            <div className="flex items-center justify-end gap-3 border-t border-[var(--m3e-outline-variant)] pt-4">
                                <M3eButton variant="text" type="button" onClick={() => setShowModal(false)}>
                                    Cancel
                                </M3eButton>
                                <M3eButton variant="filled" type="submit">
                                    {editingCategory ? 'Save Changes' : 'Create Category'}
                                </M3eButton>
                            </div>
                        </form>
            </M3eDialog>
        </div>
    );
};

export default AdminCategories;
