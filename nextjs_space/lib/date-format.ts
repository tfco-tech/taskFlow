/** Deadline display: day.month.year (e.g. 15.09.2026) */
export function formatDeadlineDate(date: Date | string | number | null | undefined): string {
  if (date == null || date === '') return '';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}.${month}.${year}`;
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

/** Parse user input (15.09.2026, 15/09/2026) to UTC midnight Date. */
export function parseDeadlineInput(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const match = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(trimmed);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return null;
  }

  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return d;
}

/** ISO date string for API (yyyy-mm-dd) from display input. */
export function deadlineInputToApiValue(value: string): string | null {
  const d = parseDeadlineInput(value);
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

export function deadlineApiToInputValue(iso: string | Date | null | undefined): string {
  return formatDeadlineDate(iso);
}
