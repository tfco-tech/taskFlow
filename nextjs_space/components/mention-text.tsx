'use client';

import { splitMentionSegments } from '@/lib/mentions';
import { cn } from '@/lib/utils';

type Props = {
  text: string;
  className?: string;
};

/** Render free text with @login highlights. */
export function MentionText({ text, className }: Props) {
  const segments = splitMentionSegments(text || '');
  if (!segments.length) return null;

  return (
    <span className={cn('whitespace-pre-wrap break-words', className)}>
      {segments.map((s, i) =>
        s.type === 'mention' ? (
          <span key={i} className="font-medium text-primary">
            @{s.value}
          </span>
        ) : (
          <span key={i}>{s.value}</span>
        ),
      )}
    </span>
  );
}
