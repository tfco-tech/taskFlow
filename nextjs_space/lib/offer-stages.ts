import { hasAdminAccess, type AdminSessionUser } from '@/lib/admin-access';

/** Client-safe constants and checks for offer requests (/offers). */

/** Kanban columns, in order: New → In progress → Done / Rejected. */
export const OFFER_STAGES = ['NEW', 'IN_PROGRESS', 'DONE', 'REJECTED'] as const;

export type OfferStage = (typeof OFFER_STAGES)[number];

/** Stages where the request is finished; no stale reminders, not counted as open. */
export const OFFER_CLOSED_STAGES: readonly OfferStage[] = ['DONE', 'REJECTED'];

export function isOfferStage(v: unknown): v is OfferStage {
  return typeof v === 'string' && (OFFER_STAGES as readonly string[]).includes(v);
}

export type OfferSessionUser = AdminSessionUser & {
  canRequestOffers?: boolean;
  isAffiliateManager?: boolean;
};

/** Admin or Affiliate Manager: sees every request and moves stages. */
export function isOfferManager(user: OfferSessionUser | null | undefined): boolean {
  if (!user) return false;
  return hasAdminAccess(user) || !!user.isAffiliateManager;
}

/** Whether the /offers tab is available to this user. */
export function canUseOffers(user: OfferSessionUser | null | undefined): boolean {
  if (!user) return false;
  return isOfferManager(user) || !!user.canRequestOffers;
}

/** Public request number shown in UI and Slack, e.g. `OR-12`. */
export function formatOfferNumber(number: number | null | undefined): string {
  if (number == null || !Number.isFinite(Number(number))) return '';
  return `OR-${Number(number)}`;
}

/**
 * What to show for a request: its title, or the first line of the description when the
 * title is empty (titles are optional). Empty string when both are empty.
 */
export function offerDisplayTitle(r: { offerName?: string | null; notes?: string | null }): string {
  const title = (r.offerName ?? '').trim();
  if (title) return title;
  const firstLine = (r.notes ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return firstLine.length > 80 ? `${firstLine.slice(0, 80)}…` : firstLine;
}

export function formatOfferRef(number: number | null | undefined, offerName?: string | null): string {
  const ref = formatOfferNumber(number);
  const name = (offerName ?? '').trim();
  if (!ref) return name || 'Offer';
  return name ? `${ref} ${name}` : ref;
}

/** Parse a geo list from an array or a comma/space separated string into upper-case codes. */
export function normalizeGeoList(input: unknown): string[] {
  const raw = Array.isArray(input) ? input.map(String) : typeof input === 'string' ? input.split(/[,;\s]+/) : [];
  const out: string[] = [];
  for (const g of raw) {
    const code = g.trim().toUpperCase();
    if (code && code.length <= 12 && !out.includes(code)) out.push(code);
  }
  return out.slice(0, 50);
}
