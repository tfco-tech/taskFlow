import { prisma } from '@/lib/prisma';
import { hasAdminAccess, type AdminSessionUser } from '@/lib/admin-access';
import type { Prisma } from '@prisma/client';

const assigneeUserSelect = { id: true, name: true, email: true, login: true } as const;

/** Admins always; others only when `canMultiAssign` is granted. */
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

async function writeAssignees(tx: Prisma.TransactionClient, taskId: string, userIds: string[]) {
  const ids = [...new Set(userIds.filter(Boolean))];
  await tx.taskAssignee.deleteMany({ where: { taskId } });
  if (ids.length > 0) {
    await tx.taskAssignee.createMany({
      data: ids.map((userId) => ({ taskId, userId })),
      skipDuplicates: true,
    });
  }
  await tx.task.update({
    where: { id: taskId },
    data: { assigneeId: ids[0] ?? null },
  });
  return ids;
}

/** Replace executors; keeps `assigneeId` = first id. Optionally mirrors to subtasks. */
export async function replaceTaskAssignees(
  taskId: string,
  userIds: string[],
  opts?: { syncSubtasks?: boolean },
): Promise<string[]> {
  const syncSubtasks = opts?.syncSubtasks !== false;

  return prisma.$transaction(async (tx) => {
    const ids = await writeAssignees(tx, taskId, userIds);
    if (syncSubtasks) {
      const subtasks = await tx.task.findMany({
        where: { parentId: taskId },
        select: { id: true },
      });
      for (const st of subtasks) {
        await writeAssignees(tx, st.id, ids);
      }
    }
    return ids;
  });
}

export async function getTaskAssigneeIds(taskId: string): Promise<string[]> {
  const rows = await prisma.taskAssignee.findMany({
    where: { taskId },
    select: { userId: true },
  });
  if (rows.length > 0) return rows.map((r) => r.userId);
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { assigneeId: true },
  });
  return task?.assigneeId ? [task.assigneeId] : [];
}

export { assigneeUserSelect };
