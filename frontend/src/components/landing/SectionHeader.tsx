import { motion } from 'framer-motion';

const ease = [0.22, 1, 0.36, 1] as const;

export const SectionHeader = ({
    title,
    subtitle,
    description,
    align = 'center',
    className = '',
}: {
    title: string;
    subtitle?: string;
    description?: string;
    align?: 'left' | 'center';
    className?: string;
}) => {
    const centered = align === 'center';

    return (
        <motion.div
            initial={{ opacity: 0, y: 32 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.7, ease }}
            className={`relative z-10 ${centered ? 'text-center' : ''} ${className}`}
        >
            {subtitle && (
                <span className="inline-flex items-center gap-2 rounded-full border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--m3e-primary)]">
                    {subtitle}
                </span>
            )}
            <h2 className="mt-4 text-3xl font-black leading-tight tracking-tight text-[var(--m3e-on-surface)] sm:text-4xl">
                {title}
            </h2>
            {description && (
                <p className={`mt-3 max-w-xl text-sm leading-relaxed text-[var(--m3e-on-surface-variant)] sm:text-base ${centered ? 'mx-auto' : ''}`}>
                    {description}
                </p>
            )}
        </motion.div>
    );
};
