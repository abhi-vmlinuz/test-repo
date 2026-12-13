import { Link } from 'react-router-dom';
import Icon from './Icon';

interface UserMenuProps {
    user?: any;
    logout?: () => void;
}

/**
 * One account pill for every layout: avatar, name, role and sign-out.
 * Text truncates and the row is capped to the viewport so it never overflows.
 */
const UserMenu = ({ user, logout }: UserMenuProps) => {
    const name = user?.username || user?.name || '';
    const initials = (name || '?').substring(0, 2).toUpperCase();
    const roleLabel = user?.role === 'superadmin' ? 'ROOT' : (user?.role || 'user').toUpperCase();

    return (
        <div className="flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 rounded-full border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]/90 py-1 pl-1 pr-1 shadow-sm backdrop-blur-md">
            <Link to="/profile" className="flex min-w-0 items-center gap-2.5 rounded-full p-0.5 transition-colors hover:bg-[var(--app-surface-2)]">
                {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={name} className="h-8 w-8 shrink-0 rounded-full border border-[var(--m3e-outline-variant)]/40 object-cover" />
                ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--m3e-primary-container)] text-[10px] font-bold text-[var(--m3e-on-primary-container)]">
                        {initials}
                    </span>
                )}
                <span className="hidden min-w-0 pr-1 text-left sm:block">
                    <span className="block max-w-[120px] truncate text-xs font-semibold text-[var(--m3e-on-surface)]">{name}</span>
                    <span className="flex items-center gap-1 text-[10px] text-[var(--m3e-on-surface-variant)]">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--m3e-primary)]" />
                        {roleLabel}
                    </span>
                </span>
            </Link>
            <button
                onClick={logout}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--m3e-on-surface-variant)] transition-colors hover:bg-[var(--app-surface-2)] hover:text-[var(--m3e-on-surface)]"
                title="Sign out"
                aria-label="Sign out"
            >
                <Icon name="logout" className="text-[18px]" />
            </button>
        </div>
    );
};

export default UserMenu;
