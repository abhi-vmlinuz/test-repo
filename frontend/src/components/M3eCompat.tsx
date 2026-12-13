import { forwardRef } from 'react';
import { M3eButton } from '@m3e/react/button';

/**
 * M3E-compatible stand-ins for the shadcn primitives this app still imports.
 *
 * M3E has no card-with-header, plain text input or tone-aware badge element,
 * so these keep the existing JSX APIs while the visual language comes from the
 * M3E surface tokens. Interactive controls delegate to the M3E elements.
 */

export const Card = ({ className = '', children, ...props }: any) => (
    <div className={`rounded-2xl border border-[var(--m3e-outline-variant)] bg-[var(--m3e-surface)] ${className}`} {...props}>
        {children}
    </div>
);

export const CardHeader = ({ className = '', children }: any) => (
    <div className={`flex flex-col gap-1 p-5 ${className}`}>{children}</div>
);

export const CardTitle = ({ className = '', children }: any) => (
    <h3 className={`text-base font-semibold text-[var(--m3e-on-surface)] ${className}`}>{children}</h3>
);

export const CardDescription = ({ className = '', children }: any) => (
    <p className={`text-xs text-[var(--m3e-on-surface-variant)] ${className}`}>{children}</p>
);

export const CardContent = ({ className = '', children }: any) => (
    <div className={`p-5 pt-0 ${className}`}>{children}</div>
);

export const Button = ({ variant = 'default', children, ...props }: any) => (
    <M3eButton
        variant={variant === 'outline' ? 'outlined' : variant === 'ghost' || variant === 'text' ? 'text' : 'filled'}
        {...props}
    >
        {/* M3E stacks direct label children vertically, so keep icon + text on one row */}
        <span className="inline-flex items-center gap-1.5 leading-none">{children}</span>
    </M3eButton>
);

export const Input = forwardRef<HTMLInputElement, any>((props, ref) => (
    <input ref={ref} {...props} />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, any>(({ className = '', ...props }, ref) => (
    <textarea
        ref={ref}
        className={`w-full rounded-xl border border-[var(--m3e-outline)] bg-[var(--m3e-surface-container-low)] px-3 py-2 text-sm text-[var(--m3e-on-surface)] placeholder:text-[var(--m3e-on-surface-variant)] focus:outline-none focus:ring-2 focus:ring-[var(--m3e-primary)] ${className}`}
        {...props}
    />
));
Textarea.displayName = 'Textarea';

/** M3E has no label element; keep the shadcn API on M3E typography. */
export const Label = ({ className = '', children, ...props }: any) => (
    <label className={`text-sm font-medium text-[var(--m3e-on-surface)] ${className}`} {...props}>
        {children}
    </label>
);

/**
 * m3e-badge has no tone API, so a className keeps its semantic colors while a
 * badge without one uses the M3E secondary-container default.
 */
export const Badge = ({ className, children, ...props }: any) => (
    <span
        className={
            className ||
            'inline-flex items-center rounded-full bg-[var(--m3e-secondary-container)] px-2 py-0.5 text-[11px] font-medium text-[var(--m3e-on-secondary-container)]'
        }
        {...props}
    >
        {children}
    </span>
);
