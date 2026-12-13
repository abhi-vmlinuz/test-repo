import { useNavigate } from 'react-router-dom';
import { M3eButton } from '@m3e/react/button';
import SymbolIcon from '@/components/Icon';

export const CtaBanner = () => {
    const navigate = useNavigate();

    return (
        <section className="relative pb-24 sm:pb-28">
            <div className="mx-auto max-w-[80rem] px-6 sm:px-10 md:px-16">
                <div className="relative overflow-hidden rounded-[2rem] bg-[var(--m3e-primary-container)] px-8 py-12 text-[var(--m3e-on-primary-container)] sm:px-12 sm:py-14">
                    <SymbolIcon
                        name="flag"
                        className="pointer-events-none absolute -right-6 -top-8 select-none text-[180px] leading-none opacity-10"
                    />
                    <div className="relative flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
                        <div className="max-w-xl">
                            <p className="text-[11px] font-bold uppercase tracking-[0.18em]">Euphoria CTF · 29-30 January 2027</p>
                            <h2 className="mt-3 text-3xl font-black leading-tight tracking-tight sm:text-4xl">
                                Ready to enter the arena?
                            </h2>
                            <p className="mt-3 text-sm font-medium leading-relaxed sm:text-base">
                                Bring your team, your laptop and your curiosity. We will bring the labs,
                                the flags and the scoreboard.
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <M3eButton variant="filled" onClick={() => navigate('/login')}>
                                <span className="inline-flex items-center gap-2 leading-none">
                                    Join the event
                                    <SymbolIcon name="arrow_forward" className="text-[16px]" />
                                </span>
                            </M3eButton>
                            <M3eButton
                                variant="filled"
                                onClick={() => navigate('/challenges')}
                                style={{
                                    '--m3e-filled-button-container-color': 'var(--m3e-surface)',
                                    '--m3e-filled-button-label-text-color': 'var(--m3e-on-surface)',
                                    '--m3e-filled-button-icon-color': 'var(--m3e-on-surface)',
                                } as React.CSSProperties}
                            >
                                Explore challenges
                            </M3eButton>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};
