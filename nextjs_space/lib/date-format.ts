/** True when deadline was stored as date-only (UTC midnight). */
export function isDeadlineDateOnly(date: Date): boolean {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

/**
 * Deadline display: DD.MM.YYYY, or DD.MM.YYYY HH:mm when a time was set.
 * Date-only values are UTC midnight; timed values use the local timezone.
 */
export function formatDeadlineDate(date: Date | string | number | null | undefined): string {
  if (date == null || date === '') return '';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';

  if (isDeadlineDateOnly(d)) {
    const day = String(d.getUTCDate()).padStart(2, '0');
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${day}.${month}.${d.getUTCFullYear()}`;
  }

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${d.getFullYear()} ${hours}:${minutes}`;
}

/** Created-at display: DD.MM.YYYY HH:mm (same date style as deadline, plus time). */
export function formatDateTime(date: Date | string | number | null | undefined): string {
  if (date == null || date === '') return '';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${year} ${hours}:${minutes}`;
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * Parse user input:
 * - 15.09.2026 / 15/09/2026 → UTC midnight (date only)
 * - 15.09.2026 14:30 → local datetime
 */
export function parseDeadlineInput(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const withTime = /^(\d{1,2})[./](\d{1,2})[./](\d{4})[ T](\d{1,2}):(\d{2})$/.exec(trimmed);
  if (withTime) {
    const day = Number(withTime[1]);
    const month = Number(withTime[2]);
    const year = Number(withTime[3]);
    const hours = Number(withTime[4]);
    const minutes = Number(withTime[5]);
    if (!isValidYmd(year, month, day)) return null;
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    const d = new Date(year, month - 1, day, hours, minutes, 0, 0);
    if (
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day ||
      d.getHours() !== hours ||
      d.getMinutes() !== minutes
    ) {
      return null;
    }
    return d;
  }

  const dateOnly = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(trimmed);
  if (!dateOnly) return null;

  const day = Number(dateOnly[1]);
  const month = Number(dateOnly[2]);
  const year = Number(dateOnly[3]);
  if (!isValidYmd(year, month, day)) return null;

  return new Date(Date.UTC(year, month - 1, day));
}

/** ISO string for API from display input (full datetime; date-only stays UTC midnight). */
export function deadlineInputToApiValue(value: string): string | null {
  const d = parseDeadlineInput(value);
  if (!d) return null;
  return d.toISOString();
}

export function deadlineApiToInputValue(iso: string | Date | null | undefined): string {
  return formatDeadlineDate(iso);
}

/** Local calendar day parts from a deadline input string. */
export function deadlineValueToLocalParts(value: string): {
  year: number;
  month: number;
  day: number;
  hours: number | null;
  minutes: number | null;
} | null {
  const parsed = parseDeadlineInput(value);
  if (!parsed) return null;
  if (isDeadlineDateOnly(parsed)) {
    return {
      year: parsed.getUTCFullYear(),
      month: parsed.getUTCMonth(),
      day: parsed.getUTCDate(),
      hours: null,
      minutes: null,
    };
  }
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth(),
    day: parsed.getDate(),
    hours: parsed.getHours(),
    minutes: parsed.getMinutes(),
  };
}

/** Build DD.MM.YYYY or DD.MM.YYYY HH:mm from local calendar parts. */
export function composeDeadlineInputValue(
  year: number,
  monthIndex: number,
  day: number,
  time?: { hours: number; minutes: number } | null,
): string {
  const dd = String(day).padStart(2, '0');
  const mm = String(monthIndex + 1).padStart(2, '0');
  const base = `${dd}.${mm}.${year}`;
  if (!time) return base;
  const hh = String(time.hours).padStart(2, '0');
  const min = String(time.minutes).padStart(2, '0');
  return `${base} ${hh}:${min}`;
}
