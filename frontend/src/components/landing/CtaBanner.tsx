import { useNavigate } from 'react-router-dom';
import { M3eButton } from '@m3e/react/button';
import SymbolIcon from '@/components/Icon';
import { FloatingShape } from '@/components/ShapeBackdrop';

export const CtaBanner = () => {
    const navigate = useNavigate();

    return (
        <section className="relative pb-24 sm:pb-28">
            <div className="mx-auto max-w-[80rem] px-6 sm:px-10 md:px-16">
                <div className="relative overflow-hidden rounded-[2.5rem] bg-[var(--m3e-primary-container)] px-8 py-16 text-[var(--m3e-on-primary-container)] sm:px-14 sm:py-20">
                    {/* shapes riding the scroll inside the panel */}
                    <div aria-hidden className="pointer-events-none absolute inset-0" data-scroll data-scroll-speed="0.05">
                        <FloatingShape name="flower" color="var(--m3e-surface)" size={150} className="-left-8 -top-6 opacity-40" spin={16} duration={13} />
                        <FloatingShape name="gem" color="var(--m3e-tertiary-container)" size={90} className="right-[8%] top-8 opacity-70" delay={0.8} duration={11} />
                        <FloatingShape name="arch" color="var(--m3e-on-primary-container)" size={130} className="-bottom-10 right-[16%] opacity-10" spin={-10} duration={15} />
                        <FloatingShape name="sunny" color="var(--m3e-secondary-container)" size={70} className="left-[16%] bottom-6 opacity-60" delay={1.4} duration={12} />
                    </div>

                    <div className="relative mx-auto max-w-3xl text-center">
                        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] opacity-80">
                            Euphoria CTF · 29-30 January 2027
                        </p>
                        <h2 className="mt-5 text-4xl font-semibold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
                            Ready to enter the arena?
                        </h2>
                        <p className="mx-auto mt-5 max-w-xl text-sm font-medium leading-relaxed opacity-80 sm:text-base">
                            Bring your team, your laptop and your curiosity. We will bring the labs,
                            the flags and the scoreboard.
                        </p>
                        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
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
                    </div>
                </div>
            </div>
        </section>
    );
};
