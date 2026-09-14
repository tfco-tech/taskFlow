/** Semantic status / priority styles — token-driven, no purple gradients */

export const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  TODO: { bg: 'hsl(var(--status-todo) / 0.15)', text: 'hsl(var(--status-todo))' },
  NEW: { bg: 'hsl(var(--status-new) / 0.15)', text: 'hsl(var(--status-new))' },
  IN_PROGRESS: { bg: 'hsl(var(--status-progress) / 0.15)', text: 'hsl(var(--status-progress))' },
  REVIEW: { bg: 'hsl(var(--status-review) / 0.15)', text: 'hsl(var(--status-review))' },
  DONE: { bg: 'hsl(var(--status-done) / 0.15)', text: 'hsl(var(--status-done))' },
  REJECTED: { bg: 'hsl(var(--status-rejected) / 0.15)', text: 'hsl(var(--status-rejected))' },
  PROBLEM: { bg: 'hsl(var(--status-problem) / 0.15)', text: 'hsl(var(--status-problem))' },
};

export const STATUS_TINT: Record<string, string> = {
  TODO: 'border-status-todo/30 bg-status-todo/5',
  NEW: 'border-status-new/30 bg-status-new/5',
  IN_PROGRESS: 'border-status-progress/30 bg-status-progress/5',
  REVIEW: 'border-status-review/30 bg-status-review/5',
  DONE: 'border-status-done/30 bg-status-done/5',
  REJECTED: 'border-status-rejected/30 bg-status-rejected/5',
  PROBLEM: 'border-status-problem/30 bg-status-problem/5',
};

export const STATUS_RING: Record<string, string> = {
  TODO: 'hover:border-status-todo/50',
  NEW: 'hover:border-status-new/50',
  IN_PROGRESS: 'hover:border-status-progress/50',
  REVIEW: 'hover:border-status-review/50',
  DONE: 'hover:border-status-done/50',
  REJECTED: 'hover:border-status-rejected/50',
  PROBLEM: 'hover:border-status-problem/50',
};

export const PRIORITY_COLORS: Record<string, { bg: string; text: string }> = {
  LOW: { bg: 'hsl(var(--priority-low) / 0.15)', text: 'hsl(var(--priority-low))' },
  MEDIUM: { bg: 'hsl(var(--priority-medium) / 0.15)', text: 'hsl(var(--priority-medium))' },
  HIGH: { bg: 'hsl(var(--priority-high) / 0.15)', text: 'hsl(var(--priority-high))' },
  CRITICAL: { bg: 'hsl(var(--priority-critical) / 0.15)', text: 'hsl(var(--priority-critical))' },
};

export const PRIORITY_BORDER: Record<string, string> = {
  LOW: 'border-l-priority-low',
  MEDIUM: 'border-l-priority-medium',
  HIGH: 'border-l-priority-high',
  CRITICAL: 'border-l-priority-critical',
};

export const PRIORITY_DOT: Record<string, string> = {
  LOW: 'bg-priority-low',
  MEDIUM: 'bg-priority-medium',
  HIGH: 'bg-priority-high',
  CRITICAL: 'bg-priority-critical',
};

/** Gradient priority chip (task cards) */
export const PRIORITY_CHIP: Record<string, string> = {
  LOW: 'priority-chip priority-chip-low',
  MEDIUM: 'priority-chip priority-chip-medium',
  HIGH: 'priority-chip priority-chip-high',
  CRITICAL: 'priority-chip priority-chip-critical',
};

/** Left border + subtle wash matching priority */
export const PRIORITY_CARD_ACCENT: Record<string, string> = {
  LOW: 'task-card-accent-low border-l-priority-low',
  MEDIUM: 'task-card-accent-medium border-l-priority-medium',
  HIGH: 'task-card-accent-high border-l-priority-high',
  CRITICAL: 'task-card-accent-critical border-l-priority-critical',
};
