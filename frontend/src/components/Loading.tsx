import { M3eLoadingIndicator } from '@m3e/react/loading-indicator';

interface LoadingProps {
  label?: string;
  size?: number;
  className?: string;
}

/** Material 3 loading indicator with an optional caption. */
export const Loading = ({ label, size = 40, className = '' }: LoadingProps) => (
  <div className={`flex flex-col items-center justify-center gap-3 ${className}`}>
    <M3eLoadingIndicator
      style={{ '--m3e-loading-indicator-active-indicator-size': `${size}px` } as React.CSSProperties}
    />
    {label && (
      <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
        {label}
      </p>
    )}
  </div>
);

/** Inline M3E loading indicator for buttons and small slots. */
export const InlineLoading = ({ size = 16, className = '' }: { size?: number; className?: string }) => (
  <M3eLoadingIndicator
    className={className}
    style={{ '--m3e-loading-indicator-active-indicator-size': `${size}px` } as React.CSSProperties}
  />
);

/** Full-screen loading state used while a route resolves. */
export const LoadingScreen = ({ label = 'Loading...' }: { label?: string }) => (
  <div
    className="min-h-screen flex items-center justify-center"
    style={{ backgroundColor: 'var(--bg-primary)' }}
  >
    <Loading label={label} size={48} />
  </div>
);
