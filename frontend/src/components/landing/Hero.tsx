import { useNavigate } from 'react-router-dom';
import { M3eButton } from '@m3e/react/button';
import SymbolIcon from '@/components/Icon';

const eventFacts = [
    { icon: 'groups', label: '200+ participants' },
    { icon: 'lan', label: 'On-site LAN · Rajagiri' },
    { icon: 'vpn_lock', label: 'WireGuard-isolated labs' },
    { icon: 'emoji_events', label: 'Team-based scoring' },
];

/**
 * Landing hero: event pitch, entry points and a terminal preview of what
 * participants see once their lab is up.
 */
export const Hero = () => {
    const navigate = useNavigate();

    return (
        <section className="relative overflow-hidden pb-12 pt-28 sm:pt-32">
            {/* soft brand fields - static colour, parallax driven by Locomotive Scroll */}
            <div aria-hidden data-scroll data-scroll-speed="0.15" className="pointer-events-none absolute -right-40 -top-56 h-[560px] w-[560px] rounded-full bg-[var(--m3e-primary-container)] opacity-50 blur-3xl" />
            <div aria-hidden data-scroll data-scroll-speed="-0.1" className="pointer-events-none absolute -left-56 top-40 h-[460px] w-[460px] rounded-full bg-[var(--m3e-tertiary-container)] opacity-40 blur-3xl" />

            <div className="relative mx-auto grid max-w-[80rem] items-center gap-14 px-6 sm:px-10 md:px-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
                <div>
                    <span className="inline-flex items-center gap-2 rounded-full border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]/80 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--m3e-on-surface-variant)] backdrop-blur">
                        <span className="relative flex h-2 w-2">
                            <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--m3e-primary)] opacity-60" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--m3e-primary)]" />
                        </span>
                        Euphoria CTF · 29-30 January 2027
                    </span>

                    <h1 className="mt-6 text-[2.6rem] font-black leading-[1.02] tracking-tight text-[var(--m3e-on-surface)] sm:text-6xl md:text-[4.2rem]">
                        Capture the flag.
                        <br />
                        Own the <span className="text-[var(--m3e-primary)]">machine.</span>
                    </h1>

                    <p className="mt-6 max-w-xl text-base font-medium leading-relaxed text-[var(--m3e-on-surface-variant)] sm:text-lg">
                        Two days of hands-on security: web, crypto, forensics, pwn, Linux and
                        competitive programming. Every team gets its own isolated lab, a live
                        scoreboard and real flags to chase.
                    </p>

                    <div className="mt-8 flex flex-wrap items-center gap-3">
                        <M3eButton variant="filled" onClick={() => navigate('/login')}>
                            <span className="inline-flex items-center gap-2 leading-none">
                                Join the event
                                <SymbolIcon name="arrow_forward" className="text-[16px]" />
                            </span>
                        </M3eButton>
                        <M3eButton variant="outlined" onClick={() => navigate('/challenges')}>
                            Explore challenges
                        </M3eButton>
                    </div>

                    <ul className="mt-10 flex flex-wrap gap-x-8 gap-y-3 text-sm font-semibold text-[var(--m3e-on-surface-variant)]">
                        {eventFacts.map((fact) => (
                            <li key={fact.label} className="inline-flex items-center gap-2">
                                <SymbolIcon name={fact.icon} className="text-[18px] text-[var(--m3e-primary)]" />
                                {fact.label}
                            </li>
                        ))}
                    </ul>
                </div>

                {/* terminal preview */}
                <div className="relative mx-auto w-full max-w-[520px]">
                    <div className="overflow-hidden rounded-[1.5rem] border border-[var(--m3e-outline-variant)] bg-[#0b0b0b] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.55)]">
                        <div className="flex items-center gap-2 border-b border-white/10 bg-[#161616] px-5 py-3">
                            <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                            <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
                            <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                            <span className="ml-3 font-mono text-[11px] text-white/40">team@euphoria: ~</span>
                        </div>
                        <div className="space-y-1.5 p-5 font-mono text-[12px] leading-relaxed sm:text-[13px]">
                            <div className="text-white/90"><span className="text-[#C9F27A]">➜</span> rlabz connect</div>
                            <div className="text-white/50">WireGuard tunnel ............ <span className="text-[#C9F27A]">up</span></div>
                            <div className="text-white/50">lab 10.13.37.4 ............... <span className="text-[#C9F27A]">ready</span></div>
                            <div className="pt-2 text-white/90"><span className="text-[#C9F27A]">➜</span> ./solve web/first-blood</div>
                            <div className="text-white/50">submitting flag ...</div>
                            <div className="text-[#C9F27A]">accepted · +100 pts · rank #12</div>
                            <div className="flex items-center gap-1 pt-1 text-white/60">
                                <span>team scoreboard updating</span>
                                <span className="inline-block h-3 w-1.5 animate-pulse bg-white/60" />
                            </div>
                        </div>
                    </div>

                    <div className="mt-4 hidden items-center gap-3 rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] px-4 py-3 shadow-sm sm:flex">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                            <SymbolIcon name="leaderboard" className="text-[20px]" />
                        </span>
                        <div className="leading-tight">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--m3e-on-surface-variant)]">Live scoreboard</p>
                            <p className="text-sm font-semibold text-[var(--m3e-on-surface)]">Every flag, instantly</p>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default Hero;
