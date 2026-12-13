import { useEffect, useRef } from 'react';
import { M3eCarousel, M3eCarouselItem } from '@m3e/react/carousel';
import type { M3eCarouselElement } from '@m3e/react/carousel';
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

export const Features = () => {
    const carouselRef = useRef<M3eCarouselElement | null>(null);

    // Auto-advance the carousel: the element's scroller lives in its shadow
    // root (.viewport), so step it a screen at a time and wrap at the end.
    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const id = window.setInterval(() => {
            if (document.hidden) return;
            const el = carouselRef.current;
            const viewport = el?.shadowRoot?.querySelector('.viewport') as HTMLElement | null;
            if (!el || !viewport) return;
            const item = el.querySelector('m3e-carousel-item');
            const step = item ? item.getBoundingClientRect().width + 8 : viewport.clientWidth;
            const max = viewport.scrollWidth - viewport.clientWidth;
            const next = viewport.scrollLeft + step;
            viewport.scrollTo({ left: next > max + 8 ? 0 : next, behavior: 'smooth' });
        }, 1600);
        return () => window.clearInterval(id);
    }, []);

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

                <M3eCarousel
                    ref={carouselRef}
                    variant="multi-browse"
                    aria-label="Platform features"
                    className="mt-14 w-full"
                >
                    {features.map((feature, index) => (
                        <M3eCarouselItem key={feature.title} className="h-[17rem]">
                            <div className="flex h-full flex-col justify-between rounded-[1.5rem] bg-[var(--m3e-primary-container)] p-6 text-[var(--m3e-on-primary-container)]">
                                <div className="flex items-start justify-between">
                                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--m3e-surface)]/85">
                                        <SymbolIcon name={feature.icon} className="text-[22px]" />
                                    </span>
                                    <span className="font-mono text-sm font-bold opacity-60">
                                        {String(index + 1).padStart(2, '0')} / {String(features.length).padStart(2, '0')}
                                    </span>
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold tracking-tight">{feature.title}</h3>
                                    <p className="mt-1.5 line-clamp-2 max-w-md text-sm leading-relaxed opacity-80">{feature.desc}</p>
                                </div>
                            </div>
                        </M3eCarouselItem>
                    ))}
                </M3eCarousel>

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
