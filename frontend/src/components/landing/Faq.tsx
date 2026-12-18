import SymbolIcon from '@/components/Icon';
import { SectionHeader } from './SectionHeader';
import { ShapeAccent } from './ShapeAccent';

const faqs = [
    {
        q: 'What do I need to bring?',
        a: 'A laptop with a modern browser, your charger and your student ID. Everything runs on the event network - no software to install.',
    },
    {
        q: 'Is it beginner friendly?',
        a: 'Yes. Challenges range from warm-up to hard, across six tracks, so a first CTF is a fine place to start.',
    },
    {
        q: 'How do I connect to my lab?',
        a: 'After your team is set up you get a WireGuard configuration and an in-browser terminal. The VPN Access page walks you through it.',
    },
    {
        q: 'Do I compete alone or in a team?',
        a: 'It is a team event. Create a team when you register, or join one with an invite from your teammates.',
    },
    {
        q: 'How is the scoreboard calculated?',
        a: 'Every accepted flag adds points to your team total, and the board updates live. Tougher challenges are worth more.',
    },
];

export const Faq = () => {
    return (
        <section id="faq" className="relative overflow-hidden py-24 sm:py-28">
            <ShapeAccent name="gem" size={130} color="var(--m3e-primary-container)" className="right-[6%] top-24 opacity-30" speed={0.14} spin={18} />
            <div className="mx-auto max-w-[60rem] px-6 sm:px-10 md:px-16">
                <div className="mb-12 text-center">
                    <SectionHeader subtitle="FAQ" title="Questions before you join" />
                </div>

                <div className="divide-y divide-[var(--m3e-outline-variant)] overflow-hidden rounded-[1.75rem] border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)]">
                    {faqs.map((item) => (
                        <details key={item.q} className="group px-6 py-5 open:bg-[var(--app-surface-1)] sm:px-8">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-[var(--m3e-on-surface)] marker:hidden">
                                {item.q}
                                <SymbolIcon
                                    name="expand_more"
                                    className="shrink-0 text-[22px] text-[var(--m3e-on-surface-variant)] transition-transform group-open:rotate-180"
                                />
                            </summary>
                            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">{item.a}</p>
                        </details>
                    ))}
                </div>
            </div>
        </section>
    );
};
