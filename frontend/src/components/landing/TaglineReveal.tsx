import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import type { MotionValue } from 'framer-motion';

const PHRASES = ['Every team', 'gets a real lab,', 'a live scoreboard,', 'and two days', 'to prove it.'];
const ACCENT = new Set([1, 2]);

const Line = ({
    index,
    text,
    progress,
}: {
    index: number;
    text: string;
    progress: MotionValue<number>;
}) => {
    // Each line arrives after the one above it: the next line is already
    // dimmed on screen while the current one is fully lit.
    const start = Math.max(0, index * 0.12 - 0.06);
    const end = Math.min(1, index * 0.12 + 0.14);
    const opacity = useTransform(progress, [start, end], [0.12, 1]);
    const x = useTransform(progress, [0, 1], [`${index * 9}%`, `${index * 9 - 10}%`]);

    return (
        <motion.p
            style={{ opacity, x }}
            className={`whitespace-nowrap text-[clamp(1.9rem,4.6vw,3.8rem)] font-semibold leading-[1.08] tracking-[-0.03em] ${
                ACCENT.has(index) ? 'text-[var(--m3e-primary)]' : 'text-[var(--m3e-on-surface)]'
            }`}
        >
            {text}
        </motion.p>
    );
};

/**
 * Locomotive-style cascade: the tagline breaks into lines that step right
 * and light up one by one as the pinned section scrolls.
 */
export const TaglineReveal = () => {
    const ref = useRef<HTMLElement>(null);
    const reduceMotion = useReducedMotion();
    const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] });

    return (
        <section ref={ref} className="relative h-[200vh] bg-[var(--m3e-surface)]">
            <div className="sticky top-0 flex h-screen items-center overflow-hidden px-6">
                <div className="mx-auto w-full max-w-[64rem]">
                    <p className="mb-10 font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--m3e-on-surface-variant)]">
                        Euphoria / 29-30 January 2027
                    </p>

                    <div className="space-y-2">
                        {PHRASES.map((phrase, i) =>
                            reduceMotion ? (
                                <p
                                    key={phrase}
                                    style={{ marginLeft: `${i * 9}%` }}
                                    className={`whitespace-nowrap text-[clamp(1.9rem,4.6vw,3.8rem)] font-semibold leading-[1.08] tracking-[-0.03em] ${
                                        ACCENT.has(i) ? 'text-[var(--m3e-primary)]' : 'text-[var(--m3e-on-surface)]'
                                    }`}
                                >
                                    {phrase}
                                </p>
                            ) : (
                                <Line key={phrase} index={i} text={phrase} progress={scrollYProgress} />
                            )
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
};
