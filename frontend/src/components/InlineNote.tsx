import Icon from '@/components/Icon';

type Tone = 'neutral' | 'info' | 'warning' | 'error';

const TONES: Record<Tone, string> = {
    neutral: 'var(--m3e-on-surface-variant)',
    info: 'var(--m3e-primary)',
    warning: 'var(--warning)',
    error: 'var(--m3e-error)',
};

/**
 * Compact one-off note (lab status, VPN hints). Replaces the large M3E callout:
 * a slim row with a thin accent on the start edge instead of a filled block.
 */
const InlineNote = ({
    icon = 'info',
    tone = 'info',
    className = '',
    children,
}: {
    icon?: string;
    tone?: Tone;
    className?: string;
    children: React.ReactNode;
}) => {
    const accent = TONES[tone];
    return (
        <div
            className={`flex items-start gap-2.5 rounded-md bg-[var(--app-surface-1)] px-3 py-2 text-xs leading-relaxed text-[var(--m3e-on-surface-variant)] border-l-2 ${className}`}
            style={{ borderLeftColor: accent }}
        >
            <Icon name={icon} className="mt-px shrink-0 text-[14px] leading-none" style={{ color: accent }} />
            <div className="min-w-0">{children}</div>
        </div>
    );
};

export default InlineNote;
