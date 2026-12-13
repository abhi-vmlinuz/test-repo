import { motion, useReducedMotion } from 'framer-motion';
import { M3eShape } from '@m3e/react/shape';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';

/**
 * Animated Material Shape decoration built from the M3E shape element.
 *
 * The shapes morph between their outlines when `name` changes and drift
 * slowly, which is the expressive motion the Euphoria theme asks for. Motion
 * is disabled when the user prefers reduced motion.
 */
export const shapeStyle = (color: string, size: number): CSSProperties => ({
    '--m3e-shape-container-color': color,
    '--m3e-shape-size': `${size}px`,
} as CSSProperties);

type ShapeName = ComponentProps<typeof M3eShape>['name'];

interface FloatingShapeProps {
    name: ShapeName;
    color: string;
    size: number;
    className?: string;
    delay?: number;
    duration?: number;
    distance?: number;
    spin?: number;
    children?: ReactNode;
}

export const FloatingShape = ({
    name,
    color,
    size,
    className = '',
    delay = 0,
    duration = 16,
    distance = 16,
    spin = 0,
    children,
}: FloatingShapeProps) => {
    const reduce = useReducedMotion();
    return (
        <motion.div
            className={`pointer-events-none absolute ${className}`}
            animate={
                reduce
                    ? undefined
                    : {
                        y: [0, -distance, 0],
                        x: [0, distance / 2, 0],
                        ...(spin ? { rotate: [0, spin, 0] } : {}),
                    }
            }
            transition={{ duration, repeat: Infinity, ease: 'easeInOut', delay }}
        >
            <M3eShape name={name} style={shapeStyle(color, size)}>
                {children}
            </M3eShape>
        </motion.div>
    );
};

/**
 * Decoration for a hero-sized panel: a handful of contrasting shapes placed
 * around the edges so they never sit under the copy.
 */
export const ShapeBackdrop = () => (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
        <FloatingShape name="flower" color="var(--m3e-primary)" size={170} className="-top-8 right-[6%] opacity-90" delay={0} duration={18} spin={8} />
        <FloatingShape name="6-sided-cookie" color="var(--m3e-tertiary-container)" size={92} className="top-[46%] -left-6 opacity-90" delay={2} duration={22} distance={10} />
        <FloatingShape name="puffy" color="var(--m3e-secondary-container)" size={74} className="bottom-[10%] right-[14%] opacity-90" delay={1} duration={15} distance={12} />
        <FloatingShape name="circle" color="var(--m3e-primary)" size={30} className="top-[16%] right-[30%]" delay={3} duration={12} distance={6} />
        <FloatingShape name="gem" color="var(--m3e-primary-container)" size={80} className="-bottom-6 left-[28%] opacity-80" delay={1.5} duration={20} distance={8} />
        <FloatingShape name="sunny" color="var(--m3e-secondary-container)" size={46} className="bottom-[22%] left-[6%] opacity-80" delay={2.5} duration={17} distance={7} />
    </div>
);

export default ShapeBackdrop;
