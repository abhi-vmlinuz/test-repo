import { Link, useNavigate } from 'react-router-dom';
import { M3eButton } from '@m3e/react/button';

/**
 * Slim landing bar: brand on the left, the two entry points on the right.
 * The section links live in the page and the footer, so the bar stays quiet.
 */
export const Navbar = () => {
    const navigate = useNavigate();

    return (
        <header className="fixed inset-x-0 top-0 z-50 border-b border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)]/75 backdrop-blur-md">
            <div className="mx-auto flex h-16 max-w-[88rem] items-center justify-between px-6 sm:px-10 md:px-16">
                <Link to="/" className="flex items-center gap-2.5" aria-label="RLabZ home">
                    <img src="/logo.png" alt="" className="h-8 w-8 object-contain" />
                    <span className="text-lg font-bold tracking-tight text-[var(--m3e-on-surface)]">RLabZ</span>
                </Link>

                <div className="flex items-center gap-2">
                    <M3eButton variant="text" onClick={() => navigate('/login')}>
                        Log in
                    </M3eButton>
                    <M3eButton variant="filled" onClick={() => navigate('/login')}>
                        Join Euphoria
                    </M3eButton>
                </div>
            </div>
        </header>
    );
};
