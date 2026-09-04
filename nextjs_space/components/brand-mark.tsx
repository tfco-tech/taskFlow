import { cn } from '@/lib/utils';

type BrandMarkProps = {
  className?: string;
  /** Compact for collapsed sidebar */
  compact?: boolean;
  /** Larger mark for login / marketing surfaces */
  size?: 'sm' | 'md' | 'lg';
};

/**
 * Product brand: SILENCE | TaskFlow
 * Style matches silence admin header — bold SILENCE + secondary product name.
 */
export function BrandMark({ className, compact = false, size = 'md' }: BrandMarkProps) {
  const silenceClass =
    size === 'lg'
      ? 'text-2xl tracking-[0.12em]'
      : size === 'sm'
        ? 'text-sm tracking-[0.08em]'
        : 'text-base tracking-[0.1em]';
  const productClass =
    size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-xs' : 'text-sm';

  if (compact) {
    return (
      <span
        className={cn(
          'font-display font-bold uppercase tracking-[0.08em] text-foreground',
          silenceClass,
          className,
        )}
        title="silence | TaskFlow"
      >
        S
      </span>
    );
  }

  return (
    <span className={cn('inline-flex items-baseline gap-1.5 whitespace-nowrap', className)}>
      <span className={cn('font-display font-bold uppercase text-foreground', silenceClass)}>
        silence
      </span>
      <span className={cn('font-normal text-muted-foreground', productClass)} aria-hidden>
        |
      </span>
      <span className={cn('font-display font-medium text-primary', productClass)}>
        TaskFlow
      </span>
    </span>
  );
}

export const BRAND_NAME = 'silence | TaskFlow';
