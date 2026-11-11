import { LOCALE_HTML_LANG, type Locale } from '@/lib/i18n/types';

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** "5 хв тому", "2 дні тому" — short relative time in the UI locale. */
export function formatRelativeTime(date: string | Date | null | undefined, locale: Locale, now = Date.now()): string {
  if (!date) return '';
  const ts = new Date(date).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.round((ts - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(LOCALE_HTML_LANG[locale] ?? 'uk', { numeric: 'auto', style: 'short' });
  for (const [unit, sec] of UNITS) {
    if (Math.abs(diffSec) >= sec) return rtf.format(Math.round(diffSec / sec), unit);
  }
  return rtf.format(0, 'minute');
}

/** Whole days since `date` (0 for today). */
export function daysSince(date: string | Date | null | undefined, now = Date.now()): number {
  if (!date) return 0;
  const ts = new Date(date).getTime();
  return Number.isNaN(ts) ? 0 : Math.max(0, Math.floor((now - ts) / (24 * 3600 * 1000)));
}

