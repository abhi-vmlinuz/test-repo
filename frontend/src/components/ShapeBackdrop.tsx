import { motion, useReducedMotion } from 'framer-motion';
import { M3eShape } from '@m3e/react/shape';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';

/**
 * Animated Material Shape decoration built from the M3E shape element.
 *
 * The shapes morph between their outlines when `name` changes and drift
 * quickly, which is the expressive motion the Euphoria theme asks for. Motion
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
    duration = 10,
    distance = 22,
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
 * Decoration for a hero-sized panel: a spread of the Material Shape library
 * placed around the edges so they never sit under the copy.
 */
export const ShapeBackdrop = () => (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
        {/* top edge */}
        <FloatingShape name="flower" color="var(--m3e-primary)" size={170} className="-top-8 right-[6%] opacity-90" delay={0} duration={9} spin={10} />
        <FloatingShape name="circle" color="var(--m3e-primary)" size={30} className="top-[14%] right-[30%]" delay={1.2} duration={7} distance={9} />
        <FloatingShape name="sunny" color="var(--m3e-secondary-container)" size={54} className="top-[6%] left-[38%] opacity-80" delay={2.4} duration={8} distance={10} />
        <FloatingShape name="arch" color="var(--m3e-tertiary-container)" size={64} className="top-[28%] right-[16%] opacity-80" delay={0.8} duration={11} distance={8} />
        {/* left edge */}
        <FloatingShape name="6-sided-cookie" color="var(--m3e-tertiary-container)" size={92} className="top-[46%] -left-6 opacity-90" delay={1.6} duration={9} distance={12} />
        <FloatingShape name="triangle" color="var(--m3e-secondary-container)" size={40} className="top-[68%] left-[4%] opacity-90" delay={2.8} duration={7} distance={8} spin={-8} />
        <FloatingShape name="pill" color="var(--m3e-primary)" size={46} className="top-[30%] left-[10%] opacity-70" delay={0.5} duration={8} distance={6} />
        {/* bottom edge */}
        <FloatingShape name="gem" color="var(--m3e-primary-container)" size={80} className="-bottom-6 left-[28%] opacity-80" delay={1.5} duration={10} distance={10} />
        <FloatingShape name="puffy" color="var(--m3e-secondary-container)" size={74} className="bottom-[10%] right-[14%] opacity-90" delay={0.9} duration={8} distance={14} />
        <FloatingShape name="hexagon" color="var(--m3e-tertiary-container)" size={38} className="bottom-[20%] left-[6%] opacity-80" delay={2.1} duration={7} distance={7} spin={12} />
        {/* right edge */}
        <FloatingShape name="diamond" color="var(--m3e-secondary-container)" size={52} className="bottom-[36%] right-[4%] opacity-80" delay={3} duration={9} distance={9} />
        <FloatingShape name="fan" color="var(--m3e-primary)" size={34} className="top-[52%] right-[8%] opacity-60" delay={1.9} duration={6} distance={5} />
        <FloatingShape name="oval" color="var(--m3e-primary-container)" size={44} className="top-[76%] right-[22%] opacity-70" delay={2.6} duration={8} distance={7} />
        <FloatingShape name="slanted" color="var(--m3e-secondary-container)" size={36} className="top-[38%] left-[30%] opacity-60" delay={3.4} duration={9} distance={6} spin={-14} />
        <FloatingShape name="pentagon" color="var(--m3e-tertiary-container)" size={30} className="bottom-[8%] right-[40%] opacity-70" delay={1.1} duration={7} distance={5} />
    </div>
);

export default ShapeBackdrop;
