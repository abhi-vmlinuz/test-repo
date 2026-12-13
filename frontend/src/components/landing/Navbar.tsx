import { M3eButton } from '@m3e/react/button';
import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, useScroll, useTransform, AnimatePresence } from 'framer-motion';
import { Menu, X } from '@/components/MaterialIcons';

export const Navbar = () => {
    const { scrollY } = useScroll();
    const [isHidden, setIsHidden] = useState(false);
    const [prevScroll, setPrevScroll] = useState(0);
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();

    // Dynamic styles based on scroll
    const isLandingPage = location.pathname === '/';

    const width = useTransform(scrollY, [0, 100], ['94%', '90%']);
    const top = useTransform(scrollY, [0, 100], ['12px', '24px']);
    const borderRadius = useTransform(scrollY, [0, 100], ['24px', '9999px']);
    const backgroundOpacity = useTransform(scrollY, [0, 100], [1, 0.92]);
    const backdropBlur = useTransform(scrollY, [0, 100], ['12px', '12px']);

    // Colors based on page type
    const textColor = isLandingPage ? 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-inverse-on-surface)]';
    const logoColor = isLandingPage ? 'text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-inverse-on-surface)]';
    const loginBtnColor = isLandingPage ? 'text-[var(--m3e-on-surface)] hover:text-blue-600' : 'text-[var(--m3e-inverse-on-surface)] hover:text-green-400';
    const mobileMenuBtnColor = isLandingPage ? 'text-[var(--m3e-on-surface)]' : 'text-[var(--m3e-inverse-on-surface)]';

    useEffect(() => {
        return scrollY.onChange((latest) => {
            const currentScroll = latest;
            if (currentScroll > prevScroll && currentScroll > 150) {
                setIsHidden(true);
            } else {
                setIsHidden(false);
            }
            setPrevScroll(currentScroll);
        });
    }, [scrollY, prevScroll]);

    const scrollToSection = (id: string) => {
        setIsMobileOpen(false);
        if (location.pathname !== '/') {
            navigate('/');
            // Add a small delay to allow navigation to complete
            setTimeout(() => {
                const element = document.getElementById(id);
                if (element) element.scrollIntoView({ behavior: 'smooth' });
            }, 100);
        } else {
            const element = document.getElementById(id);
            if (element) element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    const navItems: { name: string; action?: () => void; link?: string }[] = [
        { name: 'Features', action: () => scrollToSection('features') },
        { name: 'How it works', action: () => scrollToSection('how-it-works') },
        { name: 'FAQ', action: () => scrollToSection('faq') },
    ];

    return (
        <>
            <div className="fixed top-0 left-0 right-0 z-50 flex justify-center pointer-events-none">
                <motion.header
                    style={{
                        width,
                        top,
                        borderRadius,
                        backgroundColor: useTransform(backgroundOpacity, o =>
                            isLandingPage ? `rgba(255, 255, 255, ${o})` : `rgba(24, 24, 27, ${o})`
                        ),
                        backdropFilter: useTransform(backdropBlur, b => `blur(${b})`),
                    }}
                    animate={{
                        y: isHidden ? -100 : 0,
                    }}
                    transition={{ duration: 0.3, ease: 'easeInOut' }}
                    className={`relative px-6 py-2.5 flex items-center justify-between pointer-events-auto border border-transparent ${isLandingPage ? 'data-[scrolled=true]:border-[var(--m3e-outline-variant)]/40' : 'data-[scrolled=true]:border-[var(--m3e-inverse-on-surface)]/15'} shadow-sm transition-all min-h-[64px]`}
                >
                    {/* Logo */}
                    <Link to="/" className="flex items-center gap-2 group z-50" onClick={() => window.scrollTo(0, 0)}>
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center overflow-hidden transition-transform group-hover:scale-110">
                            <img src="/logo.png" alt="RLabZ Logo" className="w-full h-full object-contain" />
                        </div>
                        <span className={`text-xl font-bold tracking-tighter ${logoColor}`}>
                            RLabZ
                        </span>
                    </Link>

                    {/* Desktop Nav */}
                    <nav className="hidden md:flex items-center gap-8">
                        {navItems.map((item) => (
                            item.link ? (
                                <Link
                                    key={item.name}
                                    to={item.link}
                                    className={`text-sm font-medium transition-colors cursor-pointer ${textColor}`}
                                >
                                    {item.name}
                                </Link>
                            ) : (
                                <button
                                    key={item.name}
                                    onClick={item.action}
                                    className={`text-sm font-medium transition-colors cursor-pointer ${textColor}`}
                                >
                                    {item.name}
                                </button>
                            )
                        ))}
                    </nav>

                    {/* Auth Actions */}
                    <div className="hidden md:flex items-center gap-4">
                        <Link
                            to="/login"
                            className={`text-sm font-semibold transition-colors ${loginBtnColor}`}
                        >
                            Log in
                        </Link>
                        <Link to="/login">
                            <M3eButton variant="tonal">Join Euphoria</M3eButton>
                        </Link>
                    </div>

                    {/* Mobile Menu Toggle */}
                    <button
                        className={`md:hidden z-50 p-2 rounded-full hover:bg-[var(--m3e-surface)]/10 transition-colors`}
                        onClick={() => setIsMobileOpen(!isMobileOpen)}
                    >
                        {isMobileOpen ? (
                            <X className={`w-6 h-6 ${mobileMenuBtnColor}`} />
                        ) : (
                            <Menu className={`w-6 h-6 ${mobileMenuBtnColor}`} />
                        )}
                    </button>
                </motion.header>
            </div>

            {/* Mobile Menu Overlay */}
            <AnimatePresence>
                {isMobileOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: -20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        className="fixed inset-0 z-40 bg-[var(--m3e-surface)] pt-28 px-6 pb-6 md:hidden flex flex-col gap-6"
                    >
                        <nav className="flex flex-col gap-4">
                            {navItems.map((item) => (
                                item.link ? (
                                    <Link
                                        key={item.name}
                                        to={item.link}
                                        onClick={() => setIsMobileOpen(false)}
                                        className="text-2xl font-bold text-[var(--m3e-on-surface)] py-2 border-b border-[var(--m3e-outline-variant)]/30"
                                    >
                                        {item.name}
                                    </Link>
                                ) : (
                                    <button
                                        key={item.name}
                                        onClick={item.action}
                                        className="text-left text-2xl font-bold text-[var(--m3e-on-surface)] py-2 border-b border-[var(--m3e-outline-variant)]/30"
                                    >
                                        {item.name}
                                    </button>
                                )
                            ))}
                        </nav>

                        <div className="mt-auto flex flex-col gap-4">
                            <Link to="/login" onClick={() => setIsMobileOpen(false)}>
                                <M3eButton variant="outlined" className="w-full">Log in</M3eButton>
                            </Link>
                            <Link to="/login" onClick={() => setIsMobileOpen(false)}>
                                <M3eButton variant="filled" className="w-full">Get Access Now</M3eButton>
                            </Link>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
};
