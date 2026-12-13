import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'framer-motion';
import { M3eButton } from '@m3e/react/button';
import SymbolIcon from '@/components/Icon';
import { FloatingShape } from '@/components/ShapeBackdrop';

const eventFacts = [
    { icon: 'groups', label: '200+ participants' },
    { icon: 'lan', label: 'On-site LAN · Rajagiri' },
    { icon: 'vpn_lock', label: 'WireGuard-isolated labs' },
    { icon: 'emoji_events', label: 'Team-based scoring' },
];

const meta = ['RLabZ / Euphoria CTF', '29-30 January 2027', 'Rajagiri, Kerala', 'v2.0.4'];

/**
 * Landing hero in the Locomotive manner: a full-bleed green field, oversized
 * editorial type and Material Shapes riding the scroll (data-scroll-speed).
 * The supporting copy is dimmed on load and brightens as you scroll, the
 * headline stays at full strength.
 */
export const Hero = () => {
    const navigate = useNavigate();
    const ref = useRef<HTMLElement>(null);
    const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
    const supportOpacity = useTransform(scrollYProgress, [0, 0.35], [0.4, 1]);

    return (
        <section ref={ref} className="relative overflow-hidden bg-[var(--m3e-primary-container)] pb-16 pt-24 text-[var(--m3e-on-primary-container)] sm:pb-24 sm:pt-28">
            {/* shape field - parallax driven by Locomotive Scroll */}
            <div aria-hidden className="pointer-events-none absolute inset-0" data-scroll data-scroll-speed="0.08">
                <FloatingShape name="flower" color="var(--m3e-surface)" size={200} className="-left-16 top-28 opacity-60" spin={18} duration={14} />
                <FloatingShape name="sunny" color="var(--m3e-tertiary-container)" size={150} className="right-[6%] top-16 opacity-80" delay={1.2} duration={11} />
                <FloatingShape name="diamond" color="var(--m3e-secondary-container)" size={90} className="left-[38%] top-12 opacity-60" delay={0.6} duration={13} />
                <FloatingShape name="arch" color="var(--m3e-on-primary-container)" size={120} className="right-[18%] top-[46%] opacity-10" spin={-12} duration={16} />
                <FloatingShape name="gem" color="var(--m3e-surface)" size={80} className="left-[6%] bottom-[18%] opacity-50" delay={0.4} duration={12} />
                <FloatingShape name="pentagon" color="var(--m3e-tertiary-container)" size={70} className="right-[30%] bottom-[12%] opacity-70" spin={14} duration={15} />
                <FloatingShape name="pill" color="var(--m3e-on-primary-container)" size={110} className="right-[4%] bottom-[38%] opacity-10" delay={1.8} duration={17} />
                <FloatingShape name="circle" color="var(--m3e-surface)" size={46} className="left-[46%] bottom-[6%] opacity-40" spin={-20} duration={10} />
            </div>

            <div className="relative mx-auto max-w-[88rem] px-6 sm:px-10 md:px-16">
                {/* meta strip - dimmed on load, brightens with scroll */}
                <motion.div
                    style={{ opacity: supportOpacity }}
                    className="hidden items-center justify-between gap-6 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--m3e-surface)] sm:flex"
                >
                    {meta.map((item) => (
                        <span key={item}>{item}</span>
                    ))}
                </motion.div>

                <span className="mt-10 inline-flex items-center gap-2 rounded-full border border-[var(--m3e-on-primary-container)]/25 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--m3e-on-primary-container)] sm:mt-14">
                    <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--m3e-on-primary-container)] opacity-40" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--m3e-on-primary-container)]" />
                    </span>
                    Registration open
                </span>

                <h1 className="mt-8 max-w-[16ch] text-[clamp(2.8rem,9vw,8rem)] font-semibold leading-[0.95] tracking-[-0.045em]">
                    Capture the flag.
                    <br />
                    Own the <span className="text-[var(--m3e-primary)]">machine.</span>
                </h1>

                {/* entry points right under the headline */}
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

                {/* supporting copy - dimmed on load, brightens with scroll */}
                <motion.div style={{ opacity: supportOpacity }} className="mt-14 max-w-xl">
                    <p className="text-base font-medium leading-relaxed text-[var(--m3e-surface)] sm:text-lg">
                        Two days of hands-on security: web, crypto, forensics, pwn, Linux and
                        competitive programming. Every team gets its own isolated lab, a live
                        scoreboard and real flags to chase.
                    </p>

                    <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--m3e-surface)]/85">
                        {eventFacts.map((fact) => (
                            <li key={fact.label} className="inline-flex items-center gap-2">
                                <SymbolIcon name={fact.icon} className="text-[16px]" />
                                {fact.label}
                            </li>
                        ))}
                    </ul>
                </motion.div>
            </div>
        </section>
    );
};

export default Hero;
