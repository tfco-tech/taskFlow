/** Normalize Slack @handle for storage (keeps leading @ if present, trims spaces). */
export function normalizeSlackName(value: string | null | undefined): string {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

/** Display Slack handle; falls back to empty string. */
export function formatSlackName(value: string | null | undefined): string {
  return normalizeSlackName(value);
}
