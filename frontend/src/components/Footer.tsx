import { Link } from 'react-router-dom';
import SymbolIcon from '@/components/Icon';
import { FloatingShape } from '@/components/ShapeBackdrop';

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
 * Light footer for the landing page: brand and links on the page surface,
 * with the green reserved for the CTA above it.
 */
const Footer = () => (
    <footer className="relative overflow-hidden bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
        <div aria-hidden className="pointer-events-none absolute inset-0" data-scroll data-scroll-speed="0.04">
            <FloatingShape name="flower" color="var(--m3e-surface)" size={170} className="-right-10 -top-10 opacity-30" spin={14} duration={15} />
            <FloatingShape name="diamond" color="var(--m3e-tertiary-container)" size={80} className="left-[8%] top-10 opacity-60" delay={0.9} duration={12} />
            <FloatingShape name="pill" color="var(--m3e-on-primary-container)" size={100} className="left-[46%] -bottom-8 opacity-10" spin={-12} duration={17} />
        </div>

        <div className="mx-auto max-w-[80rem] px-6 py-14 sm:px-10 md:px-16">
            <div className="flex flex-col gap-12 lg:flex-row lg:justify-between">
                <div className="max-w-sm">
                    <div className="flex items-center gap-2.5">
                        <img src="/logo.png" alt="" className="h-8 w-8 object-contain" />
                        <span className="text-xl font-black tracking-tight text-[var(--m3e-on-primary-container)]">Euphoria</span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[var(--m3e-on-primary-container)]/80">RLabZ CTF · 29-30 January 2027</p>
                    <p className="mt-4 text-sm leading-relaxed text-[var(--m3e-on-primary-container)]/80">
                        A self-hosted hacking event: every participant gets an isolated
                        machine, a live scoreboard and a team to take it on with.
                    </p>
                    <div className="mt-6 flex items-center gap-2">
                        {socials.map((social) => (
                            <a
                                key={social.label}
                                href={social.href}
                                aria-label={social.label}
                                className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--m3e-on-primary-container)]/25 text-[var(--m3e-on-primary-container)] transition-colors hover:bg-[var(--m3e-on-primary-container)]/10"
                            >
                                <SymbolIcon name={social.icon} className="text-[20px]" />
                            </a>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
                    {linkGroups.map((group) => (
                        <div key={group.title}>
                            <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--m3e-on-primary-container)]/70">{group.title}</div>
                            <ul className="space-y-2">
                                {group.links.map((link) => (
                                    <li key={link.label}>
                                        <Link
                                            to={link.href}
                                            className="text-sm font-medium text-[var(--m3e-on-primary-container)] transition-colors hover:text-[var(--m3e-on-primary-container)]/70"
                                        >
                                            {link.label}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            </div>

            <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-[var(--m3e-on-primary-container)]/20 pt-6 text-xs font-medium text-[var(--m3e-on-primary-container)]/70 sm:flex-row sm:items-center">
                <span>© 2027 RLabZ. Built for Euphoria.</span>
                <span className="inline-flex items-center gap-2">
                    <SymbolIcon name="lock" className="text-[14px]" />
                    Self-hosted · no cloud dependency
                </span>
            </div>
        </div>
    </footer>
);

export default Footer;
