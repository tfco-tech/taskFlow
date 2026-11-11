'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';
import { formatDateTime } from '@/lib/date-format';
import { formatRelativeTime } from '@/lib/offer-time';

type StageLog = { fromStage: string | null; toStage: string; createdAt: string };

/**
 * Progress of a request along New → In progress → Done.
 * A rejected request ends with a "Rejected" step placed where it stopped.
 * Under each reached step: when the request got there.
 */
export function OfferStageProgress({ stage, logs }: { stage: string; logs: StageLog[] }) {
  const { t, locale } = useTranslation();
  const reduceMotion = useReducedMotion();
  const rejected = stage === 'REJECTED';
  const everInProgress = logs.some((l) => l.toStage === 'IN_PROGRESS');

  const steps: string[] = rejected ? (everInProgress ? ['NEW', 'IN_PROGRESS', 'REJECTED'] : ['NEW', 'REJECTED']) : ['NEW', 'IN_PROGRESS', 'DONE'];
  const current = Math.max(0, steps.indexOf(stage));
  const finished = stage === 'DONE' || rejected;
  const fill = steps.length > 1 ? (current / (steps.length - 1)) * 100 : 100;

  /** Latest time the request entered each step (stages can be revisited). */
  const reachedAt = (s: string): string | null => {
    for (let i = logs.length - 1; i >= 0; i -= 1) if (logs[i].toStage === s) return logs[i].createdAt;
    return null;
  };

  return (
    <div className="pt-1" role="group" aria-label={t('offers.progress')}>
      {/* Track: nodes sit on it at equal distances; the fill grows to the current step. */}
      <div className="relative mx-3 h-6">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted" />
        <motion.div
          className={cn('absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full', rejected ? 'bg-muted-foreground/40' : 'bg-primary')}
          initial={reduceMotion ? false : { width: 0 }}
          animate={{ width: `${fill}%` }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
        {steps.map((s, i) => {
          const done = i < current || (i === current && finished);
          const active = i === current && !finished;
          const isReject = s === 'REJECTED';
          const left = steps.length > 1 ? (i / (steps.length - 1)) * 100 : 0;
          return (
            <div key={s} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${left}%` }}>
              {active && !reduceMotion && (
                <motion.span
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-primary/30"
                  initial={{ scale: 1, opacity: 0.6 }}
                  animate={{ scale: 2.1, opacity: 0 }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                />
              )}
              <motion.span
                className={cn(
                  'relative flex h-6 w-6 items-center justify-center rounded-full border-2 bg-card transition-colors',
                  isReject && i === current
                    ? 'border-destructive/70 text-destructive'
                    : done && rejected
                      ? 'border-muted-foreground/50 bg-muted text-muted-foreground'
                      : done
                        ? 'border-primary bg-primary text-primary-foreground'
                      : active
                        ? 'border-primary text-primary'
                        : 'border-border text-muted-foreground',
                )}
                initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: reduceMotion ? 0 : 0.08 * i, duration: 0.25 }}
                aria-current={i === current ? 'step' : undefined}
              >
                {isReject && i === current ? (
                  <X className="h-3.5 w-3.5" strokeWidth={3} />
                ) : done ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                ) : (
                  <span className={cn('h-2 w-2 rounded-full', active ? 'bg-primary' : 'bg-transparent')} />
                )}
              </motion.span>
            </div>
          );
        })}
      </div>

      {/* Labels aligned under the nodes: first left, last right, middle centered. */}
      <div className="mt-2.5 grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const at = i <= current ? reachedAt(s) : null;
          const align = i === 0 ? 'items-start text-left' : i === steps.length - 1 ? 'items-end text-right' : 'items-center text-center';
          return (
            <div key={s} className={cn('flex min-w-0 flex-col', align)}>
              <span
                className={cn(
                  'truncate text-sm',
                  i === current ? (s === 'REJECTED' ? 'font-semibold text-destructive' : 'font-semibold text-foreground') : i < current ? 'text-foreground/80' : 'text-muted-foreground',
                )}
              >
                {t(`offers.stage.${s}`)}
              </span>
              <span className="mt-0.5 h-4 truncate text-xs text-muted-foreground" title={at ? formatDateTime(at) : undefined}>
                {at ? formatRelativeTime(at, locale) : i > current ? t('offers.stepUpcoming') : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
