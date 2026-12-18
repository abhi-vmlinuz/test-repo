import { motion, useReducedMotion } from 'framer-motion';
import { M3eShape } from '@m3e/react/shape';
import type { ComponentProps } from 'react';
import { shapeStyle } from '@/components/ShapeBackdrop';

type ShapeName = ComponentProps<typeof M3eShape>['name'];

interface ShapeAccentProps {
    name: ShapeName;
    size: number;
    color: string;
    className?: string;
    /** Locomotive parallax speed: positive lags behind the scroll, negative leads. */
    speed?: number;
    spin?: number;
    duration?: number;
}

/**
 * A Material Shape decoration for a section. The wrapper rides the scroll
 * through Locomotive's data-scroll-speed, the shape itself drifts and spins.
 */
export const ShapeAccent = ({
    name,
    size,
    color,
    className = '',
    speed = 0.1,
    spin = 14,
    duration = 16,
}: ShapeAccentProps) => {
    const reduce = useReducedMotion();

    return (
        <div aria-hidden data-scroll data-scroll-speed={speed} className={`pointer-events-none absolute ${className}`}>
            <motion.div
                animate={reduce ? undefined : { rotate: [0, spin, 0], y: [0, -14, 0] }}
                transition={{ duration, repeat: Infinity, ease: 'easeInOut' }}
            >
                <M3eShape name={name} style={shapeStyle(color, size)} />
            </motion.div>
        </div>
    );
};
