import { prisma } from '@/lib/prisma';

/** Removes a user and cleans up relations that block deletion. */
export async function deleteUserWithRelations(userId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.department.updateMany({
      where: { headId: userId },
      data: { headId: null },
    });

    await tx.taskAssignee.deleteMany({ where: { userId } });

    await tx.task.updateMany({
      where: { assigneeId: userId },
      data: { assigneeId: null },
    });

    await tx.comment.deleteMany({ where: { authorId: userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.notification.updateMany({ where: { actorId: userId }, data: { actorId: null } });

    // Delete created tasks bottom-up (subtasks first).
    let guard = 0;
    while (guard++ < 500) {
      const leaf = await tx.task.findFirst({
        where: { creatorId: userId, subtasks: { none: {} } },
        select: { id: true },
      });
      if (!leaf) break;
      await tx.task.delete({ where: { id: leaf.id } });
    }

    // Remove any remaining created tasks (e.g. subtasks owned by other users).
    let guard2 = 0;
    while (guard2++ < 500) {
      const task = await tx.task.findFirst({
        where: { creatorId: userId },
        select: { id: true },
      });
      if (!task) break;
      await tx.task.deleteMany({ where: { parentId: task.id } });
      await tx.task.delete({ where: { id: task.id } });
    }

    const remaining = await tx.task.count({ where: { creatorId: userId } });
    if (remaining > 0) {
      throw new Error('Failed to delete all tasks created by this user');
    }

    await tx.user.delete({ where: { id: userId } });
  });
}
