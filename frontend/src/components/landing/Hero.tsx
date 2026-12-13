import { useNavigate } from 'react-router-dom';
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
 * The entry points sit right under the headline, the supporting detail below.
 */
export const Hero = () => {
    const navigate = useNavigate();

    return (
        <section className="relative overflow-hidden bg-[var(--m3e-primary-container)] pb-16 pt-24 text-[var(--m3e-on-primary-container)] sm:pb-24 sm:pt-28">
            {/* shape field - parallax driven by Locomotive Scroll */}
            <div aria-hidden className="pointer-events-none absolute inset-0" data-scroll data-scroll-speed="0.08">
                <FloatingShape name="flower" color="var(--m3e-surface)" size={200} className="-left-16 top-28 opacity-60" spin={18} duration={14} />
                <FloatingShape name="sunny" color="var(--m3e-tertiary-container)" size={150} className="right-[6%] top-16 opacity-80" delay={1.2} duration={11} />
                <FloatingShape name="arch" color="var(--m3e-on-primary-container)" size={120} className="right-[18%] top-[46%] opacity-10" spin={-12} duration={16} />
                <FloatingShape name="diamond" color="var(--m3e-secondary-container)" size={90} className="left-[38%] top-12 opacity-60" delay={0.6} duration={13} />
            </div>

            <div className="relative mx-auto max-w-[88rem] px-6 sm:px-10 md:px-16">
                {/* meta strip */}
                <div className="hidden items-center justify-between gap-6 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--m3e-on-primary-container)]/70 sm:flex">
                    {meta.map((item) => (
                        <span key={item}>{item}</span>
                    ))}
                </div>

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

                <div className="mt-14 max-w-xl">
                    <p className="text-base font-medium leading-relaxed text-[var(--m3e-on-primary-container)]/80 sm:text-lg">
                        Two days of hands-on security: web, crypto, forensics, pwn, Linux and
                        competitive programming. Every team gets its own isolated lab, a live
                        scoreboard and real flags to chase.
                    </p>

                    <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--m3e-on-primary-container)]/70">
                        {eventFacts.map((fact) => (
                            <li key={fact.label} className="inline-flex items-center gap-2">
                                <SymbolIcon name={fact.icon} className="text-[16px]" />
                                {fact.label}
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </section>
    );
};

export default Hero;
