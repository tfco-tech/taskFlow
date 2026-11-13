'use client';

import Link from 'next/link';
import { Clock, MessageSquare, Paperclip, UserX } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatOfferNumber, OFFER_CLOSED_STAGES, offerDisplayTitle } from '@/lib/offer-stages';
import { daysSince, formatRelativeTime } from '@/lib/offer-time';
import { OfferStageBadge } from '@/components/offer-stage-badge';
import { useTranslation } from '@/context/locale-context';

export type OfferListItem = {
  id: string;
  number: number;
  offerName: string;
  notes?: string | null;
  geo: string[];
  stage: string;
  stageChangedAt?: string;
  updatedAt: string;
  buyer: { id: string; name: string; login: string } | null;
  manager: { id: string; name: string; login: string } | null;
  _count?: { comments: number; attachments: number };
};

/** Open requests waiting this many days on one stage are flagged on the card. */
const STALE_DAYS = 3;

export function OfferCard({
  offer,
  compact,
  hideStage,
  isOwn,
  showManagerHints,
  draggable,
  onDragStart,
  onDragEnd,
}: {
  offer: OfferListItem;
  compact?: boolean;
  hideStage?: boolean;
  /** Mark the viewer's own request (useful when a department shares requests). */
  isOwn?: boolean;
  /** Affiliate Manager view: highlight unassigned and stuck requests. */
  showManagerHints?: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: () => void;
}) {
  const { t, locale } = useTranslation();
  const open = !(OFFER_CLOSED_STAGES as readonly string[]).includes(offer.stage);
  const waitingDays = open ? daysSince(offer.stageChangedAt ?? offer.updatedAt) : 0;
  const stale = waitingDays >= STALE_DAYS;
  const unassigned = showManagerHints && open && !offer.manager;
  const comments = offer._count?.comments ?? 0;
  const attachments = offer._count?.attachments ?? 0;

  return (
    <Link
      href={`/offers/${offer.id}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card
        variant="interactive"
        className={cn(
          'relative overflow-hidden border-border/70 shadow-none transition-shadow hover:border-border hover:shadow-md',
          draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        )}
      >
        <div className={cn('space-y-2.5', compact ? 'p-3' : 'p-4')}>
          <div className="flex items-start justify-between gap-2">
            <h3 className={cn('font-semibold leading-snug line-clamp-2 break-words', compact ? 'text-sm' : 'text-base')}>
              {offerDisplayTitle(offer) || formatOfferNumber(offer.number)}
            </h3>
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
              {formatOfferNumber(offer.number)}
            </span>
          </div>

          {(offer.geo.length > 0 || !hideStage || isOwn || unassigned || stale) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {!hideStage && <OfferStageBadge stage={offer.stage} />}
              {offer.geo.map((g) => (
                <span key={g} className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tracking-wide text-foreground/80">
                  {g}
                </span>
              ))}
              {isOwn && (
                <span className="text-[11px] font-medium text-muted-foreground">· {t('offers.mine')}</span>
              )}
              {unassigned && (
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <UserX className="h-3 w-3" /> {t('offers.unassigned')}
                </span>
              )}
              {stale && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground/80"
                  title={t('offers.staleTip', { days: waitingDays })}
                >
                  <Clock className="h-3 w-3" /> {t('offers.waitingDays', { days: waitingDays })}
                </span>
              )}
            </div>
          )}

          <div className="space-y-1 border-t border-border/50 pt-2 text-xs text-muted-foreground">
            <p className="truncate">
              <span className="text-foreground/80" title={t('offers.field.buyer')}>
                {offer.buyer?.name ?? '—'}
              </span>
              {offer.manager && (
                <span title={t('offers.field.manager')}>
                  {' → '}
                  {offer.manager.name}
                </span>
              )}
            </p>
            <div className="flex items-center gap-2">
              {comments > 0 && (
                <span className="inline-flex items-center gap-0.5" title={t('offers.comments')}>
                  <MessageSquare className="h-3 w-3" /> {comments}
                </span>
              )}
              {attachments > 0 && (
                <span className="inline-flex items-center gap-0.5" title={t('offers.files')}>
                  <Paperclip className="h-3 w-3" /> {attachments}
                </span>
              )}
              <span className="ml-auto tabular-nums" title={new Date(offer.updatedAt).toLocaleString()}>
                {formatRelativeTime(offer.updatedAt, locale)}
              </span>
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
