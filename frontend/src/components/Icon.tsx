import type { CSSProperties, HTMLAttributes } from 'react';
import '@/styles/material-symbols.css';

interface IconProps extends HTMLAttributes<HTMLSpanElement> {
  /** Material Symbols ligature name, e.g. "dashboard", "logout". */
  name: string;
  filled?: boolean;
  weight?: 100 | 200 | 300 | 400 | 500 | 600 | 700;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * Material Symbols icon from the bundled variable font.
 *
 * The glyph is selected by ligature, so the icon name is the text content.
 */
const Icon = ({ name, filled = false, weight = 400, size, className = '', style, ...rest }: IconProps) => (
  <span
    aria-hidden="true"
    className={`material-symbols-outlined select-none ${className}`}
    style={{
      fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' ${weight}, 'GRAD' 0, 'opsz' 24`,
      ...(size ? { fontSize: size } : null),
      ...style,
    }}
    {...rest}
  >
    {name}
  </span>
);

export default Icon;
