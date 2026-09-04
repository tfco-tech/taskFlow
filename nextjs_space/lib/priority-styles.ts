import type { CSSProperties } from 'react';

export type PriorityKey = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';


const PRIORITY_GRADIENT_FROM: Record<PriorityKey, string> = {
  LOW: '--priority-low-from',
  MEDIUM: '--priority-medium-from',
  HIGH: '--priority-high-from',
  CRITICAL: '--priority-critical-from',
};

const PRIORITY_GRADIENT_TO: Record<PriorityKey, string> = {
  LOW: '--priority-low-to',
  MEDIUM: '--priority-medium-to',
  HIGH: '--priority-high-to',
  CRITICAL: '--priority-critical-to',
};

export function normalizePriority(priority: string | null | undefined): PriorityKey {
  if (priority === 'LOW' || priority === 'MEDIUM' || priority === 'HIGH' || priority === 'CRITICAL') {
    return priority;
  }
  return 'MEDIUM';
}

/** Left accent strip only — no background wash on the card */
export function getPriorityCardStyles(priority: string | null | undefined): {
  strip: CSSProperties;
  wash: CSSProperties;
} {
  const key = normalizePriority(priority);
  const from = PRIORITY_GRADIENT_FROM[key];
  const to = PRIORITY_GRADIENT_TO[key];

  return {
    strip: {
      background: `linear-gradient(180deg, hsl(var(${from})), hsl(var(${to})))`,
    },
    wash: {},   // no tint — keep card background clean
  };
}

/** Gradient priority chip */
export function getPriorityChipStyle(priority: string | null | undefined): CSSProperties {
  const key = normalizePriority(priority);
  const from = PRIORITY_GRADIENT_FROM[key];
  const to = PRIORITY_GRADIENT_TO[key];
  return {
    background: `linear-gradient(135deg, hsl(var(${from})), hsl(var(${to})))`,
    color: '#fff',
    textShadow: '0 1px 1px rgb(0 0 0 / 0.2)',
  };
}
