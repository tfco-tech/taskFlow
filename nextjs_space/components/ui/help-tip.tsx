'use client';

import { HelpCircle } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';

/**
 * Small inline "?" icon that reveals a short explanation on hover/focus.
 * Use next to section titles, labels, or controls that may not be self-evident.
 */
export function HelpTip({
  text,
  className,
  side = 'top',
}: {
  text: string;
  className?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
}) {
  const { t } = useTranslation();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={t('common.hintAria')}
          onClick={(e) => e.preventDefault()}
          className={cn(
            'inline-flex items-center justify-center text-muted-foreground/70 hover:text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full',
            className,
          )}
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side} className="max-w-xs text-xs leading-relaxed">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
