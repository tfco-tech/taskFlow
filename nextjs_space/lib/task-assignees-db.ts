import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';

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

/** Replace executors; keeps `assigneeId` = first id. Optionally mirrors to subtasks. Server-only. */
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
