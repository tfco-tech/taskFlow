'use client';

import { cn } from '@/lib/utils';
import { getPriorityChipStyle } from '@/lib/priority-styles';
import { useTranslation } from '@/context/locale-context';

/** Gradient priority label — green / blue / orange / red by level */
export function PriorityBadge({
  priority,
  className,
}: {
  priority: string;
  className?: string;
}) {
  const { priorityLabels } = useTranslation();

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide shadow-sm',
        className,
      )}
      style={getPriorityChipStyle(priority)}
    >
      {priorityLabels[priority] ?? priority}
    </span>
  );
}
