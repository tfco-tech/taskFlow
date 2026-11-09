/** App display timezone — Ukraine (GMT+2 / GMT+3 with DST). */
export const APP_TIME_ZONE = 'Europe/Kyiv';

/** True when deadline was stored as date-only (UTC midnight). */
export function isDeadlineDateOnly(date: Date): boolean {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

type ZonedParts = {
  year: number;
  month: number; // 0-based
  day: number;
  hours: number;
  minutes: number;
};

/** Calendar / clock parts of an instant in the given IANA timezone. */
export function getZonedParts(
  date: Date,
  timeZone: string = APP_TIME_ZONE,
): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '0';

  let hours = Number(get('hour'));
  if (hours === 24) hours = 0;

  return {
    year: Number(get('year')),
    month: Number(get('month')) - 1,
    day: Number(get('day')),
    hours,
    minutes: Number(get('minute')),
  };
}

/**
 * Build a UTC Date that represents the given wall-clock time in `timeZone`
 * (e.g. 14.09.2026 09:08 in Europe/Kyiv).
 */
export function zonedTimeToUtc(
  year: number,
  monthIndex: number,
  day: number,
  hours: number,
  minutes: number,
  timeZone: string = APP_TIME_ZONE,
): Date {
  let ms = Date.UTC(year, monthIndex, day, hours, minutes, 0, 0);
  for (let i = 0; i < 3; i++) {
    const d = new Date(ms);
    const p = getZonedParts(d, timeZone);
    const asUtc = Date.UTC(p.year, p.month, p.day, p.hours, p.minutes);
    const want = Date.UTC(year, monthIndex, day, hours, minutes);
    ms += want - asUtc;
  }
  return new Date(ms);
}

/** Instant a deadline expires: the exact time, or the end of the Kyiv day for date-only values. */
export function deadlineDueAt(deadline: Date | string): Date {
  const d = new Date(deadline);
  if (!isDeadlineDateOnly(d)) return d;
  return zonedTimeToUtc(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0);
}

const CLOSED_TASK_STATUSES = ['DONE', 'REJECTED'];

export function isTaskOverdue(
  deadline: Date | string | null | undefined,
  status: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!deadline || CLOSED_TASK_STATUSES.includes(status ?? '')) return false;
  return deadlineDueAt(deadline).getTime() < now.getTime();
}

export function isTaskDueToday(
  deadline: Date | string | null | undefined,
  status: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!deadline || CLOSED_TASK_STATUSES.includes(status ?? '')) return false;
  if (isTaskOverdue(deadline, status, now)) return false;
  const d = new Date(deadline);
  const today = getZonedParts(now);
  const day = isDeadlineDateOnly(d)
    ? { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() }
    : getZonedParts(d);
  return day.year === today.year && day.month === today.month && day.day === today.day;
}

/**
 * Display timestamps: DD/MM/YY, h:mm AM/PM in Europe/Kyiv.
 * Example: 14/09/26, 9:08 AM
 */
export function formatDateTime(date: Date | string | number | null | undefined): string {
  if (date == null || date === '') return '';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const day = get('day');
  const month = get('month');
  const year = get('year');
  const hour = get('hour');
  const minute = get('minute');
  const dayPeriod = (get('dayPeriod') || '').toUpperCase();

  return `${day}/${month}/${year}, ${hour}:${minute} ${dayPeriod}`.trim();
}

/**
 * Deadline display: DD.MM.YYYY, or DD.MM.YYYY HH:mm (24h) in Europe/Kyiv when a time was set.
 * Date-only values are UTC midnight calendar dates.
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

  const p = getZonedParts(d);
  const day = String(p.day).padStart(2, '0');
  const month = String(p.month + 1).padStart(2, '0');
  const hours = String(p.hours).padStart(2, '0');
  const minutes = String(p.minutes).padStart(2, '0');
  return `${day}.${month}.${p.year} ${hours}:${minutes}`;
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
 * - 15.09.2026 14:30 → Europe/Kyiv wall clock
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
    return zonedTimeToUtc(year, month - 1, day, hours, minutes);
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

/** Europe/Kyiv calendar day parts from a deadline input string. */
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
  const p = getZonedParts(parsed);
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hours: p.hours,
    minutes: p.minutes,
  };
}

/** Build DD.MM.YYYY or DD.MM.YYYY HH:mm from calendar parts (Europe/Kyiv wall clock). */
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
