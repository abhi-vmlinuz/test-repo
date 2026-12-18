import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'framer-motion';
import { M3eButton } from '@m3e/react/button';
import SymbolIcon from '@/components/Icon';
import { FloatingShape } from '@/components/ShapeBackdrop';

/**
 * Full-bleed green closing panel: one short message, dimmed until it
 * scrolls into view, then brightening with the scroll.
 */
export const CtaBanner = () => {
    const navigate = useNavigate();
    const ref = useRef<HTMLElement>(null);
    const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.3'] });
    const opacity = useTransform(scrollYProgress, [0, 1], [0.25, 1]);

    return (
        <section
            ref={ref}
            className="relative overflow-hidden bg-[var(--m3e-primary-container)] py-28 text-[var(--m3e-on-primary-container)] sm:py-36"
        >
            <div aria-hidden className="pointer-events-none absolute inset-0" data-scroll data-scroll-speed="0.06">
                <FloatingShape name="flower" color="var(--m3e-surface)" size={190} className="-left-12 top-10 opacity-40" spin={18} duration={10} distance={38} />
                <FloatingShape name="gem" color="var(--m3e-tertiary-container)" size={100} className="right-[10%] top-16 opacity-80" delay={0.7} duration={8} distance={30} />
                <FloatingShape name="arch" color="var(--m3e-on-primary-container)" size={150} className="-bottom-12 right-[26%] opacity-10" spin={-12} duration={12} distance={26} />
                <FloatingShape name="sunny" color="var(--m3e-secondary-container)" size={80} className="left-[18%] bottom-10 opacity-60" delay={1.2} duration={9} distance={34} />
            </div>

            <div className="relative mx-auto max-w-[88rem] px-6 sm:px-10 md:px-16">
                <motion.p
                    style={{ opacity }}
                    className="max-w-[20ch] text-[clamp(2.5rem,6.5vw,6rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-[var(--m3e-on-surface)]"
                >
                    See you in the arena.
                </motion.p>

                <motion.p
                    style={{ opacity }}
                    className="mt-8 font-mono text-[11px] font-medium uppercase tracking-[0.22em]"
                >
                    Euphoria CTF · 29-30 January 2027 · Rajagiri
                </motion.p>

                <div className="mt-10 flex flex-wrap items-center gap-3">
                    <M3eButton
                        variant="filled"
                        onClick={() => navigate('/login')}
                        style={{
                            '--m3e-filled-button-container-color': 'var(--m3e-surface)',
                            '--m3e-filled-button-label-text-color': 'var(--m3e-on-surface)',
                            '--m3e-filled-button-icon-color': 'var(--m3e-on-surface)',
                        } as React.CSSProperties}
                    >
                        <span className="inline-flex items-center gap-2 leading-none">
                            Join the event
                            <SymbolIcon name="arrow_forward" className="text-[16px]" />
                        </span>
                    </M3eButton>
                    <M3eButton
                        variant="outlined"
                        onClick={() => navigate('/challenges')}
                        style={{
                            '--m3e-outlined-button-label-text-color': 'var(--m3e-on-primary-container)',
                            '--m3e-outlined-button-outline-color': 'var(--m3e-on-primary-container)',
                            '--m3e-outlined-button-icon-color': 'var(--m3e-on-primary-container)',
                        } as React.CSSProperties}
                    >
                        Explore challenges
                    </M3eButton>
                </div>
            </div>
        </section>
    );
};
