/** Derive display name from login when admin creates user without explicit name. */
export function nameFromLogin(login: string): string {
  return login.trim();
}

export function normalizeLogin(login: string): string {
  return login.trim().toLowerCase();
}
