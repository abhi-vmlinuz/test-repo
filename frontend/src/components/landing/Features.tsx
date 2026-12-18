import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import SymbolIcon from '@/components/Icon';
import { SectionHeader } from './SectionHeader';
import { ShapeAccent } from './ShapeAccent';

const features = [
    {
        icon: 'shield_lock',
        title: 'Isolated labs',
        desc: 'Every team gets its own sandboxed environment. No interference, no shared boxes.',
    },
    {
        icon: 'terminal',
        title: 'Browser terminal',
        desc: 'A full Linux workspace in the browser over WireGuard - nothing to install.',
    },
    {
        icon: 'bolt',
        title: 'Instant validation',
        desc: 'Flags are checked the moment you submit them. No manual grading, no waiting.',
    },
    {
        icon: 'leaderboard',
        title: 'Live scoreboard',
        desc: 'Watch the board move as solves land. Team scoring, updated in real time.',
    },
    {
        icon: 'groups',
        title: 'Team play',
        desc: 'Form a team, split the challenges and climb the board together.',
    },
    {
        icon: 'route',
        title: 'Six tracks',
        desc: 'Web, crypto, forensics, pwn, Linux and competitive programming.',
    },
];

const tracks = [
    { icon: 'language', name: 'Web' },
    { icon: 'enhanced_encryption', name: 'Crypto' },
    { icon: 'travel_explore', name: 'Forensics' },
    { icon: 'memory', name: 'Pwn' },
    { icon: 'terminal', name: 'Linux' },
    { icon: 'code', name: 'Competitive Programming' },
];

/**
 * Expressive 3-up carousel: three cards fully in view, the row steps one card
 * at a time and wraps seamlessly. Clicking a card jumps the row to it.
 */
export const Features = () => {
    const viewportRef = useRef<HTMLDivElement>(null);
    const reduceMotion = useReducedMotion();
    const [paused, setPaused] = useState(false);

    const rafRef = useRef<number | null>(null);

    // Same easing curve as the Lenis wrapper, so the carousel decelerates
    // exactly like the page scroll instead of using the browser's curve.
    const step = useCallback((direction: 1 | -1) => {
        const el = viewportRef.current;
        if (!el) return;
        const card = el.querySelector<HTMLElement>('[data-card]');
        const size = card ? card.offsetWidth + 20 : el.clientWidth / 3;
        const max = el.scrollWidth - el.clientWidth;
        const raw = el.scrollLeft + direction * size;
        const target = Math.min(Math.max(raw, 0), max);

        if (reduceMotion) {
            el.scrollLeft = target;
            return;
        }

        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        const setWidth = size * features.length;
        // Keep the position inside one set: the list is rendered twice, so
        // shifting by a full set is invisible and the loop never jumps.
        if (el.scrollLeft >= setWidth) el.scrollLeft -= setWidth;
        if (el.scrollLeft < 0) el.scrollLeft += setWidth;
        const start = el.scrollLeft;
        const delta = target - start;
        const duration = 750;
        const t0 = performance.now();
        const ease = (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t));
        const tick = (now: number) => {
            const p = Math.min(1, (now - t0) / duration);
            el.scrollLeft = start + delta * ease(p);
            if (p < 1) {
                rafRef.current = requestAnimationFrame(tick);
            } else {
                if (el.scrollLeft >= setWidth) el.scrollLeft -= setWidth;
                rafRef.current = null;
            }
        };
        rafRef.current = requestAnimationFrame(tick);
    }, [reduceMotion]);

    useEffect(() => {
        if (reduceMotion || paused) return;
        const id = window.setInterval(() => step(1), 1800);
        return () => window.clearInterval(id);
    }, [reduceMotion, paused, step]);

    return (
        <section id="features" className="relative overflow-hidden py-24 sm:py-28">
            <ShapeAccent name="flower" size={170} color="var(--m3e-primary-container)" className="-right-10 top-20 opacity-40" speed={0.18} spin={20} />
            <ShapeAccent name="sunny" size={110} color="var(--m3e-tertiary-container)" className="left-[3%] bottom-24 opacity-30" speed={-0.1} spin={-16} duration={13} />

            <div className="mx-auto max-w-[80rem] px-6 sm:px-10 md:px-16">
                <div className="mx-auto mb-14 max-w-2xl text-center">
                    <SectionHeader
                        subtitle="Built for the arena"
                        title="Everything you need to compete"
                        description="One platform for the whole event - from the first login to the final scoreboard."
                    />
                </div>

                <div
                    ref={viewportRef}
                    onMouseEnter={() => setPaused(true)}
                    onMouseLeave={() => setPaused(false)}
                    className="flex gap-5 overflow-x-auto pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                    {[...features, ...features].map((feature, index) => (
                        <button
                            key={index}
                            data-card
                            type="button"
                            onClick={() => step(1)}
                            className="group flex h-[20rem] w-[calc((100%-2.5rem)/3)] min-w-[calc((100%-2.5rem)/3)] flex-col justify-between rounded-[1.75rem] bg-[var(--m3e-primary-container)] p-7 text-left text-[var(--m3e-surface)] outline-none transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 focus-visible:ring-2 focus-visible:ring-[var(--m3e-surface)] focus-visible:ring-offset-2"
                        >
                            <div className="flex items-start justify-between">
                                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--m3e-surface)]/85">
                                    <SymbolIcon name={feature.icon} className="text-[22px]" />
                                </span>
                                <span className="font-mono text-xs font-bold opacity-60">
                                    {String((index % features.length) + 1).padStart(2, '0')} / {String(features.length).padStart(2, '0')}
                                </span>
                            </div>
                            <div>
                                <h3 className="text-xl font-bold tracking-tight text-[var(--m3e-surface)]">{feature.title}</h3>
                                <p className="mt-1.5 text-sm leading-relaxed text-[var(--m3e-surface)]/80">{feature.desc}</p>
                            </div>
                        </button>
                    ))}
                </div>

                {/* tracks */}
                <div className="mt-16 rounded-[2rem] border border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] p-8 sm:p-10">
                    <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--m3e-primary)]">Challenge tracks</p>
                            <h3 className="mt-2 text-2xl font-bold tracking-tight text-[var(--m3e-on-surface)]">Pick your battlefield</h3>
                        </div>
                        <ul className="flex flex-wrap gap-2.5">
                            {tracks.map((track) => (
                                <li
                                    key={track.name}
                                    className="inline-flex items-center gap-2 rounded-full border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] px-4 py-2 text-sm font-medium text-[var(--m3e-on-surface)]"
                                >
                                    <SymbolIcon name={track.icon} className="text-[16px] text-[var(--m3e-primary)]" />
                                    {track.name}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </section>
    );
};
