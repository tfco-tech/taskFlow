import type { Prisma } from '@prisma/client';
import { hasAdminAccess, type AdminSessionUser } from '@/lib/admin-access';
import { parseDepartmentIds } from '@/lib/team-products';

export { parseDepartmentIds };

export type NewsManagerUser = AdminSessionUser & {
  role?: string;
};

/** Create / edit / delete department news: ADMIN, super admin, or department HEAD. */
export function canManageNews(user: NewsManagerUser | null | undefined): boolean {
  if (!user) return false;
  return hasAdminAccess(user) || user.role === 'HEAD';
}

export const DEFAULT_URGENT_INTERVAL_MINUTES = 15;
export const MIN_URGENT_INTERVAL_MINUTES = 1;
export const MAX_URGENT_INTERVAL_MINUTES = 24 * 60;

export const newsInclude = {
  author: { select: { id: true, name: true } },
  departments: {
    include: { department: { select: { id: true, name: true } } },
  },
} satisfies Prisma.NewsInclude;

/** Active + not expired news visible to a department (empty links = everyone). */
export function accessibleNewsWhere(
  departmentId: string | null | undefined,
  opts?: { includeInactive?: boolean },
): Prisma.NewsWhereInput {
  const now = new Date();
  const departmentScope: Prisma.NewsWhereInput = {
    OR: [
      { departments: { none: {} } },
      ...(departmentId ? [{ departments: { some: { departmentId } } }] : []),
    ],
  };

  if (opts?.includeInactive) {
    return departmentScope;
  }

  return {
    isActive: true,
    AND: [
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      departmentScope,
    ],
  };
}

export function clampUrgentInterval(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_URGENT_INTERVAL_MINUTES;
  return Math.min(
    MAX_URGENT_INTERVAL_MINUTES,
    Math.max(MIN_URGENT_INTERVAL_MINUTES, Math.round(n)),
  );
}

export function parseExpiresAt(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return null;
  return d;
}
