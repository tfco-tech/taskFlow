import { hasAdminAccess, type AdminSessionUser } from '@/lib/admin-access';

export const assigneeUserSelect = { id: true, name: true, email: true, login: true } as const;

/** Admins always; others only when `canMultiAssign` is granted. Client-safe. */
export function userCanMultiAssign(
  user: (AdminSessionUser & { canMultiAssign?: boolean }) | null | undefined,
): boolean {
  if (!user) return false;
  return hasAdminAccess(user) || !!user.canMultiAssign;
}

/** Prisma filter: task assigned to this user (legacy column or join rows). */
export function assignedToUserFilter(userId: string) {
  return {
    OR: [{ assigneeId: userId }, { assignees: { some: { userId } } }],
  };
}

export function normalizeAssigneeIds(
  assigneeIds?: unknown,
  assigneeId?: unknown,
): string[] {
  const fromList = Array.isArray(assigneeIds)
    ? assigneeIds.filter((id): id is string => typeof id === 'string' && !!id)
    : [];
  if (fromList.length > 0) return [...new Set(fromList)];
  if (typeof assigneeId === 'string' && assigneeId) return [assigneeId];
  return [];
}
