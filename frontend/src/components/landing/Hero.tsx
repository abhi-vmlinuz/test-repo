import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { M3eButton } from '@m3e/react/button';
import type { CSSProperties } from 'react';
import ShapeBackdrop from '@/components/ShapeBackdrop';
import SymbolIcon from '@/components/Icon';

/**
 * Euphoria landing hero: one expressive panel in the event palette with
 * animated M3E shapes, the event pitch and the two entry points.
 */
export const Hero = () => {
    const navigate = useNavigate();
    const reduce = useReducedMotion();

    const rise = reduce
        ? {}
        : {
            initial: { opacity: 0, y: 24 },
            animate: { opacity: 1, y: 0 },
            transition: { duration: 0.6, ease: 'easeOut' as const },
        };

    return (
        <section className="relative w-full pt-24">
            <div className="relative overflow-hidden rounded-b-[2.5rem] bg-[var(--m3e-primary-container)] px-6 pb-16 pt-10 sm:px-10 md:px-16 md:pb-24 md:pt-14">
                <ShapeBackdrop />

                <div className="mx-auto max-w-[88rem]">
                    <motion.div {...rise} className="relative z-10 max-w-3xl">
                        <span className="inline-flex items-center gap-2 rounded-full bg-[var(--m3e-surface)]/70 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--m3e-on-primary-container)] backdrop-blur">
                            <SymbolIcon name="event" className="text-[14px]" />
                            Euphoria CTF · 29-30 January 2027
                        </span>

                        <h1 className="mt-6 text-4xl font-black leading-[0.95] tracking-tight text-[var(--m3e-on-primary-container)] sm:text-6xl md:text-7xl">
                            Euphoria:
                            <br />
                            capture the flag,
                            <br />
                            own the machine.
                        </h1>

                        <p className="mt-6 max-w-xl text-base font-medium leading-relaxed text-[var(--m3e-on-primary-container)]/80 sm:text-lg">
                            Two days of web, crypto, forensics, pwn and competitive programming.
                            Every participant gets their own isolated lab over WireGuard, a live
                            scoreboard, and a team to take it on with.
                        </p>

                        <div className="mt-8 flex flex-wrap items-center gap-3">
                            <M3eButton variant="filled" onClick={() => navigate('/login')}>
                                <span className="inline-flex items-center gap-2 leading-none">
                                    Join the event
                                    <SymbolIcon name="arrow_forward" className="text-[16px]" />
                                </span>
                            </M3eButton>
                            <M3eButton
                                variant="filled"
                                onClick={() => navigate('/challenges')}
                                style={{
                                    '--m3e-filled-button-container-color': 'var(--m3e-surface)',
                                    '--m3e-filled-button-label-text-color': 'var(--m3e-on-surface)',
                                    '--m3e-filled-button-icon-color': 'var(--m3e-on-surface)',
                                } as CSSProperties}
                            >
                                View challenges
                            </M3eButton>
                        </div>

                        <div className="mt-10 flex flex-wrap gap-x-8 gap-y-2 text-sm font-semibold text-[var(--m3e-on-primary-container)]/70">
                            <span className="inline-flex items-center gap-2"><SymbolIcon name="groups" className="text-[16px]" /> 200+ participants</span>
                            <span className="inline-flex items-center gap-2"><SymbolIcon name="leaderboard" className="text-[16px]" /> Live scoreboard</span>
                            <span className="inline-flex items-center gap-2"><SymbolIcon name="vpn_lock" className="text-[16px]" /> WireGuard-isolated labs</span>
                        </div>
                    </motion.div>
                </div>
            </div>
        </section>
    );
};

export default Hero;
