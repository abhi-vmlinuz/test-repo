import SymbolIcon from '@/components/Icon';
import { SectionHeader } from './SectionHeader';
import { ShapeAccent } from './ShapeAccent';

const steps = [
    { icon: 'person_add', title: 'Create your account', desc: 'One login with your email - no local setup, no installs.' },
    { icon: 'groups', title: 'Form your team', desc: 'Start a team or join one with an invite from your teammates.' },
    { icon: 'vpn_key', title: 'Connect your lab', desc: 'Grab your WireGuard config and open the browser terminal.' },
    { icon: 'flag', title: 'Solve and climb', desc: 'Submit flags and watch the board move.' },
];

export const HowItWorks = () => {
    return (
        <section id="how-it-works" className="relative overflow-hidden py-24 sm:py-28">
            <ShapeAccent name="diamond" size={120} color="var(--m3e-primary)" className="left-[4%] top-16 opacity-15" speed={0.12} spin={12} />
            <ShapeAccent name="arch" size={140} color="var(--m3e-tertiary)" className="right-[5%] bottom-10 opacity-15" speed={-0.08} spin={-10} duration={18} />
            <div className="mx-auto max-w-[80rem] px-6 sm:px-10 md:px-16">
                <div className="mx-auto mb-14 max-w-2xl text-center">
                    <SectionHeader
                        subtitle="How it works"
                        title="From signup to your first flag"
                        description="Four steps between you and the arena. Everything runs on the event network."
                    />
                </div>

                <ol className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                    {steps.map((step, index) => (
                        <li
                            key={step.title}
                            className="relative flex h-full flex-col rounded-[1.75rem] border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] p-7"
                        >
                            <div className="mb-6 flex items-center justify-between">
                                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--m3e-primary-container)] text-[var(--m3e-on-primary-container)]">
                                    <SymbolIcon name={step.icon} className="text-[24px]" />
                                </span>
                                <span aria-hidden className="font-mono text-3xl font-black text-[var(--m3e-outline-variant)]">
                                    {String(index + 1).padStart(2, '0')}
                                </span>
                            </div>
                            <h3 className="text-lg font-bold tracking-tight text-[var(--m3e-on-surface)]">{step.title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-[var(--m3e-on-surface-variant)]">{step.desc}</p>
                        </li>
                    ))}
                </ol>
            </div>
        </section>
    );
};
