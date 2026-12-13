import { M3eLoadingIndicator } from '@m3e/react/loading-indicator';
import { M3eSkeleton } from '@m3e/react/skeleton';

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

interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  shape?: 'rounded' | 'circular' | 'square' | 'auto';
  animation?: 'pulse' | 'wave' | 'none';
  className?: string;
  style?: React.CSSProperties;
}

/** M3E skeleton placeholder that keeps the layout stable while content loads. */
export const Skeleton = ({
  width = '100%',
  height = 16,
  shape = 'rounded',
  animation = 'wave',
  className = '',
  style,
}: SkeletonProps) => (
  <M3eSkeleton
    shape={shape}
    animation={animation}
    className={className}
    style={{ display: 'block', ...style } as React.CSSProperties}
  >
    <div style={{ width, height }} />
  </M3eSkeleton>
);
