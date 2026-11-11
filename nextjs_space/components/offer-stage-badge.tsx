'use client';

import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';

/**
 * Stage colour is used sparingly: only a small dot carries it, and only finished stages
 * (done / rejected) get a distinct tone. Open stages stay neutral.
 */
export function offerStageDotClass(stage: string): string {
  if (stage === 'DONE') return 'bg-status-done';
  if (stage === 'REJECTED') return 'bg-destructive';
  if (stage === 'IN_PROGRESS') return 'bg-primary';
  return 'bg-muted-foreground/50';
}

export function OfferStageDot({ stage, className }: { stage: string; className?: string }) {
  return <span aria-hidden className={cn('inline-block h-1.5 w-1.5 shrink-0 rounded-full', offerStageDotClass(stage), className)} />;
}

export function OfferStageBadge({ stage, className }: { stage: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-foreground/80',
        className,
      )}
    >
      <OfferStageDot stage={stage} />
      {t(`offers.stage.${stage}`)}
    </span>
  );
}
