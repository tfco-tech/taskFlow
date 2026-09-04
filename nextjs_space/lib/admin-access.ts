export type AdminSessionUser = {
  id?: string;
  role?: string;
  isSuperAdmin?: boolean;
};

/** Full admin access: role ADMIN or super-admin flag. */
export function hasAdminAccess(user: AdminSessionUser | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' || !!user.isSuperAdmin;
}
