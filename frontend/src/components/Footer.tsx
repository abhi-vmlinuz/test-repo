import { Link } from 'react-router-dom';
import SymbolIcon from '@/components/Icon';
import { M3eShape } from '@m3e/react/shape';
import type { CSSProperties } from 'react';

const linkGroups = [
    {
        title: 'Event',
        links: [
            { label: 'Challenges', href: '/challenges' },
            { label: 'Leaderboard', href: '/leaderboard' },
            { label: 'Teams', href: '/team' },
        ],
    },
    {
        title: 'Participant',
        links: [
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Profile', href: '/profile' },
            { label: 'VPN Access', href: '/access' },
        ],
    },
    {
        title: 'Platform',
        links: [
            { label: 'About', href: '/about' },
            { label: 'Community', href: '/community' },
            { label: 'Contact', href: '/contact' },
        ],
    },
];

const socials = [
    { icon: 'chat', label: 'Discord', href: '#' },
    { icon: 'code', label: 'GitHub', href: '#' },
    { icon: 'alternate_email', label: 'Twitter', href: '#' },
];

/**
 * Euphoria footer: the same expressive green panel as the hero, so the page
 * opens and closes with one visual language.
 */
const Footer = () => (
    <footer className="relative z-10 px-4 pb-6 pt-10 md:px-8">
        <div className="mx-auto max-w-[88rem]">
            <div className="relative overflow-hidden rounded-[2.5rem] bg-[var(--m3e-primary-container)] px-6 py-12 text-[var(--m3e-on-primary-container)] sm:px-10 md:px-16">
                <div className="relative z-10 flex flex-col gap-12 lg:flex-row lg:justify-between">
                    <div className="max-w-sm">
                        <div className="text-3xl font-black tracking-tight">Euphoria</div>
                        <p className="mt-2 text-sm font-semibold opacity-70">RLabZ CTF · 29-30 January 2027</p>
                        <p className="mt-4 text-sm leading-relaxed opacity-70">
                            A self-hosted hacking event: every participant gets an isolated
                            machine, a live scoreboard and a team to take it on with.
                        </p>
                        <div className="mt-6 flex items-center gap-2">
                            {socials.map((social) => (
                                <a
                                    key={social.label}
                                    href={social.href}
                                    aria-label={social.label}
                                    className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--m3e-surface)]/40 transition-colors hover:bg-[var(--m3e-surface)]/70"
                                >
                                    <SymbolIcon name={social.icon} className="text-[20px]" />
                                </a>
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
                        {linkGroups.map((group) => (
                            <div key={group.title}>
                                <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] opacity-60">{group.title}</div>
                                <ul className="space-y-2">
                                    {group.links.map((link) => (
                                        <li key={link.label}>
                                            <Link to={link.href} className="text-sm font-medium opacity-80 transition-opacity hover:opacity-100">
                                                {link.label}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="relative z-10 mt-12 flex flex-col items-start justify-between gap-3 border-t border-[var(--m3e-on-primary-container)]/15 pt-6 text-xs font-medium opacity-60 sm:flex-row sm:items-center">
                    <span>© 2027 RLabZ. Built for Euphoria.</span>
                    <span className="inline-flex items-center gap-2">
                        <SymbolIcon name="lock" className="text-[14px]" />
                        Self-hosted · no cloud dependency
                    </span>
                </div>

                {/* Decorative shapes echoing the hero */}
                <div className="pointer-events-none absolute -bottom-10 -right-8 opacity-20" aria-hidden>
                    <M3eShape name="flower" style={{ '--m3e-shape-container-color': 'var(--m3e-on-primary-container)', '--m3e-shape-size': '180px' } as CSSProperties} />
                </div>
                <div className="pointer-events-none absolute -top-6 right-24 opacity-15" aria-hidden>
                    <M3eShape name="sunny" style={{ '--m3e-shape-container-color': 'var(--m3e-on-primary-container)', '--m3e-shape-size': '90px' } as CSSProperties} />
                </div>
            </div>
        </div>
    </footer>
);

export default Footer;
