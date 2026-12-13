import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import type { MotionValue } from 'framer-motion';

/**
 * Locomotive-style scroll moment: the section pins while the tagline
 * lights up word by word. Lenis (mounted by SmoothScroll) does the
 * smoothing, framer-motion maps scroll progress to each word.
 */
const TAGLINE = 'Every team gets a real lab, a live scoreboard, and two days to prove it.';
const ACCENT = new Set(['real', 'lab,', 'live', 'scoreboard,', 'prove', 'it.']);

const Word = ({
    word,
    progress,
    range,
}: {
    word: string;
    progress: MotionValue<number>;
    range: [number, number];
}) => {
    const opacity = useTransform(progress, range, [0.2, 1]);
    return (
        <motion.span
            style={{ opacity }}
            className={ACCENT.has(word) ? 'text-[var(--m3e-primary)]' : undefined}
        >
            {word}{' '}
        </motion.span>
    );
};

export const TaglineReveal = () => {
    const ref = useRef<HTMLElement>(null);
    const reduceMotion = useReducedMotion();
    const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] });
    const words = TAGLINE.split(' ');

    return (
        <section ref={ref} className="relative h-[200vh] bg-[var(--m3e-surface)]">
            <div className="sticky top-0 flex h-screen items-center justify-center px-6">
                <div className="mx-auto max-w-[64rem]">
                    <p className="mb-8 font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--m3e-on-surface-variant)]">
                        Euphoria / 29-30 January 2027
                    </p>
                    <p className="text-[clamp(2rem,5vw,4.5rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--m3e-on-surface)]">
                        {reduceMotion
                            ? words.map((word, i) => (
                                  <span
                                      key={i}
                                      className={ACCENT.has(word) ? 'text-[var(--m3e-primary)]' : undefined}
                                  >
                                      {word}{' '}
                                  </span>
                              ))
                            : words.map((word, i) => (
                                  <Word
                                      key={i}
                                      word={word}
                                      progress={scrollYProgress}
                                      range={[i / words.length, (i + 1) / words.length]}
                                  />
                              ))}
                    </p>
                </div>
            </div>
        </section>
    );
};
