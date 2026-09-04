/** Public sequential task id shown in UI and Slack, e.g. `#42`. */
export function formatTaskNumber(number: number | null | undefined): string {
  if (number == null || !Number.isFinite(Number(number))) return '';
  return `#${Number(number)}`;
}

/** `#42 Title` (or title / #N alone if one is missing). */
export function formatTaskRef(
  number: number | null | undefined,
  title?: string | null,
): string {
  const ref = formatTaskNumber(number);
  const name = (title ?? '').trim() || 'Untitled';
  return ref ? `${ref} ${name}` : name;
}
