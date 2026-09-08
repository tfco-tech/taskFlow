'use client';

import { formatDeadlineDate } from '@/lib/date-format';
import { cn } from '@/lib/utils';

type DeadlineDateProps = {
  date: Date | string | number | null | undefined;
  className?: string;
};

/** Displays deadline as DD.MM.YYYY or DD.MM.YYYY HH:mm when time is set */
export function DeadlineDate({ date, className }: DeadlineDateProps) {
  const text = formatDeadlineDate(date);
  if (!text) return null;
  return (
    <span suppressHydrationWarning className={cn(className)}>
      {text}
    </span>
  );
}
