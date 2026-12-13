import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import type { MotionValue } from 'framer-motion';

const ROWS = 7;
const REPEAT = 5;

const Row = ({ index, progress }: { index: number; progress: MotionValue<number> }) => {
    // Diagonal cascade: each row starts further right than the one above it.
    const start = `${index * 10}%`;
    const end = `${index * 10 - 16}%`;
    const x = useTransform(progress, [0, 1], [start, end]);

    // Rows arrive one after another as the wall scrolls in.
    const fadeStart = index * 0.06;
    const opacity = useTransform(progress, [fadeStart, fadeStart + 0.16], [0, 1]);
    const solid = index % 3 === 1;

    return (
        <motion.div
            style={{ x, opacity }}
            className="whitespace-nowrap text-[clamp(3.5rem,9vw,8rem)] font-semibold leading-[0.92] tracking-[-0.05em]"
        >
            {Array.from({ length: REPEAT }).map((_, i) => (
                <span
                    key={i}
                    className={
                        solid
                            ? 'text-[var(--m3e-on-surface)]'
                            : i % 2 === 0
                              ? 'text-[var(--m3e-on-surface)]/15'
                              : 'text-[var(--m3e-primary)]/35'
                    }
                >
                    Euphoria<sup className="ml-1 align-super text-[0.35em] font-medium">®</sup>{' '}
                </span>
            ))}
        </motion.div>
    );
};

/**
 * Locomotive-style wordmark wall: oversized repeated brand rows cascading
 * from the top left, drifting as the section scrolls and arriving one row
 * after another.
 */
export const TaglineReveal = () => {
    const ref = useRef<HTMLElement>(null);
    const reduceMotion = useReducedMotion();
    const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });

    return (
        <section ref={ref} className="relative overflow-hidden bg-[var(--m3e-surface)] py-24 sm:py-32">
            <div className="pointer-events-none select-none space-y-1 sm:space-y-2" aria-hidden>
                {Array.from({ length: ROWS }).map((_, i) =>
                    reduceMotion ? (
                        <div
                            key={i}
                            style={{ marginLeft: `${i * 10}%` }}
                            className="whitespace-nowrap text-[clamp(3.5rem,9vw,8rem)] font-semibold leading-[0.92] tracking-[-0.05em] text-[var(--m3e-on-surface)]/15"
                        >
                            Euphoria® Euphoria® Euphoria®
                        </div>
                    ) : (
                        <Row key={i} index={i} progress={scrollYProgress} />
                    )
                )}
            </div>

            <div className="relative mx-auto mt-16 max-w-[80rem] px-6 text-center sm:px-10 md:px-16">
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--m3e-on-surface-variant)]">
                    Euphoria / 29-30 January 2027 / Rajagiri
                </p>
                <p className="mx-auto mt-4 max-w-2xl text-lg font-medium leading-relaxed text-[var(--m3e-on-surface-variant)] sm:text-xl">
                    Every team gets a real lab, a live scoreboard, and two days to prove it.
                </p>
            </div>
        </section>
    );
};
