import { useEffect } from 'react';
import LocomotiveScroll from 'locomotive-scroll';

interface SmoothScrollProps {
    children: React.ReactNode;
}

/**
 * Locomotive Scroll v5 (Lenis under the hood) drives the landing page:
 * smooth scrolling plus the `data-scroll` parallax layer. Elements opt in
 * with `data-scroll` and tune their speed with `data-scroll-speed`.
 */
export const SmoothScroll = ({ children }: SmoothScrollProps) => {
    useEffect(() => {
        const locomotiveScroll = new LocomotiveScroll({
            lenisOptions: {
                duration: 1.2,
                easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
                orientation: 'vertical',
                gestureOrientation: 'vertical',
            },
        });

        return () => {
            locomotiveScroll.destroy();
        };
    }, []);

    return (
        <div className="w-full min-h-screen" data-scroll-container>
            {children}
        </div>
    );
};
