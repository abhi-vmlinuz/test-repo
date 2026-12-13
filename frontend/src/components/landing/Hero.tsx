import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import type { MotionValue } from 'framer-motion';
import { M3eButton } from '@m3e/react/button';
import SymbolIcon from '@/components/Icon';
import { FloatingShape } from '@/components/ShapeBackdrop';

const eventFacts = [
    { icon: 'groups', label: '200+ participants' },
    { icon: 'lan', label: 'On-site LAN · Rajagiri' },
    { icon: 'vpn_lock', label: 'WireGuard-isolated labs' },
    { icon: 'emoji_events', label: 'Team-based scoring' },
];

const metaMid = ['Euphoria CTF · 29-30 January 2027', 'Rajagiri, Kerala'];

const DESCRIPTION =
    'Two days of hands-on security: web, crypto, forensics, pwn, Linux and competitive programming. ' +
    'Every team gets its own isolated lab, a live scoreboard and real flags to chase.';

/** One word that brightens as its slice of the scroll range passes. */
const RevealWord = ({
    children,
    progress,
    range,
}: {
    children: React.ReactNode;
    progress: MotionValue<number>;
    range: [number, number];
}) => {
    const opacity = useTransform(progress, range, [0.22, 1]);
    return (
        <motion.span style={{ opacity }} className="inline-block">
            {children}&nbsp;
        </motion.span>
    );
};

const revealRange = (index: number, total: number, start: number, end: number): [number, number] => [
    start + ((end - start) * index) / total,
    start + ((end - start) * (index + 1)) / total,
];

/**
 * Landing hero in the Locomotive manner: a full-bleed green field, oversized
 * editorial type and Material Shapes riding the scroll (data-scroll-speed).
 * The supporting copy brightens word by word as you scroll, the headline
 * stays at full strength.
 */
export const Hero = () => {
    const navigate = useNavigate();
    const ref = useRef<HTMLElement>(null);
    const reduceMotion = useReducedMotion();
    const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
    const words = DESCRIPTION.split(' ');

    return (
        <section ref={ref} className="relative flex min-h-[100svh] flex-col overflow-hidden bg-[var(--m3e-primary-container)] pb-16 pt-6 text-[var(--m3e-on-primary-container)] sm:pb-24 sm:pt-8">
            {/* shape field - parallax driven by Locomotive Scroll */}
            <div aria-hidden className="pointer-events-none absolute inset-0" data-scroll data-scroll-speed="0.12">
                <FloatingShape name="flower" color="var(--m3e-surface)" size={210} className="-left-16 top-24 opacity-60" spin={24} duration={9} distance={46} />
                <FloatingShape name="sunny" color="var(--m3e-tertiary-container)" size={150} className="right-[5%] top-12 opacity-80" delay={0.8} duration={7} distance={38} />
                <FloatingShape name="diamond" color="var(--m3e-secondary-container)" size={92} className="left-[38%] top-10 opacity-60" delay={0.4} duration={8} distance={30} spin={18} />
                <FloatingShape name="arch" color="var(--m3e-on-primary-container)" size={130} className="right-[17%] top-[44%] opacity-10" spin={-14} duration={10} distance={24} />
                <FloatingShape name="gem" color="var(--m3e-surface)" size={84} className="left-[5%] bottom-[16%] opacity-50" delay={0.2} duration={7} distance={34} spin={20} />
                <FloatingShape name="pentagon" color="var(--m3e-tertiary-container)" size={74} className="right-[30%] bottom-[10%] opacity-80" spin={16} duration={9} distance={40} />
                <FloatingShape name="pill" color="var(--m3e-on-primary-container)" size={112} className="right-[3%] bottom-[38%] opacity-10" delay={1.4} duration={11} distance={26} />
                <FloatingShape name="circle" color="var(--m3e-surface)" size={48} className="left-[46%] bottom-[5%] opacity-50" spin={-24} duration={6} distance={22} />
                <FloatingShape name="fan" color="var(--m3e-secondary-container)" size={70} className="left-[30%] top-[56%] opacity-40" delay={1.1} duration={8} distance={30} spin={-18} />
                <FloatingShape name="oval" color="var(--m3e-surface)" size={56} className="right-[42%] top-[30%] opacity-30" delay={1.6} duration={6} distance={20} spin={12} />
            </div>

            {/* meta strip - full bleed, extreme ends */}
            <div className="relative hidden items-center justify-between gap-6 px-6 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--m3e-surface)] sm:flex sm:px-10 md:px-16">
                <span>RLabZ</span>
                <span className="flex items-center gap-36">
                    {metaMid.map((item) => (
                        <span key={item}>{item}</span>
                    ))}
                </span>
                <span>© 2027</span>
            </div>

            <div className="relative mx-auto max-w-[88rem] px-6 sm:px-10 md:px-16">

                <span className="mt-8 inline-flex items-center gap-2 rounded-full border border-[var(--m3e-on-primary-container)]/25 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--m3e-on-primary-container)] sm:mt-12">
                    <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--m3e-on-primary-container)] opacity-40" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--m3e-on-primary-container)]" />
                    </span>
                    Registration open
                </span>

                <h1 className="mt-8 max-w-[16ch] text-[clamp(2.8rem,9vw,8rem)] font-semibold leading-[0.95] tracking-[-0.045em]">
                    {['Capture the flag.', 'Own the'].map((line, i) => (
                        <motion.span
                            key={line}
                            className="block"
                            initial={reduceMotion ? false : { opacity: 0, y: -56 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.08 + i * 0.1 }}
                        >
                            {line}
                            {i === 1 && <> <span className="text-[var(--m3e-primary)]">machine.</span></>}
                        </motion.span>
                    ))}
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
                            '--m3e-outlined-button-label-text-color': 'var(--m3e-surface)',
                            '--m3e-outlined-button-outline-color': 'var(--m3e-surface)',
                            '--m3e-outlined-button-icon-color': 'var(--m3e-surface)',
                        } as React.CSSProperties}
                    >
                        Explore challenges
                    </M3eButton>
                </div>

                <div className="mt-14 max-w-xl">
                    {/* description: words brighten in reading order as you scroll */}
                    <p className="text-base font-medium leading-relaxed text-[var(--m3e-surface)] sm:text-lg">
                        {words.map((word, i) => (
                            <RevealWord key={i} progress={scrollYProgress} range={revealRange(i, words.length, 0.05, 0.45)}>
                                {word}
                            </RevealWord>
                        ))}
                    </p>

                    <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--m3e-surface)]">
                        {eventFacts.map((fact, i) => (
                            <RevealWord key={fact.label} progress={scrollYProgress} range={revealRange(i, eventFacts.length, 0.45, 0.6)}>
                                <span className="inline-flex items-center gap-2">
                                    <SymbolIcon name={fact.icon} className="text-[16px]" />
                                    {fact.label}
                                </span>
                            </RevealWord>
                        ))}
                    </ul>
                </div>
            </div>
        </section>
    );
};

export default Hero;
