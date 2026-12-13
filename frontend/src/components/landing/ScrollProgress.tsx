import { motion, useScroll, useSpring } from 'framer-motion';

/**
 * Scroll progress tracking, Locomotive style: a hairline that fills as the
 * page scrolls. Lenis keeps the read smooth, the spring removes the jitter.
 */
export const ScrollProgress = () => {
    const { scrollYProgress } = useScroll();
    const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });

    return (
        <motion.div
            aria-hidden
            style={{ scaleX }}
            className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-[var(--m3e-primary)]"
        />
    );
};
