export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { deleteStoredFile } from '@/lib/file-storage';
import { getTaskAccess, taskAccessUserFromSession } from '@/lib/task-access';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const attachment = await prisma.attachment.findUnique({ where: { id } });
  if (!attachment) return NextResponse.json({ error: 'Не знайдено' }, { status: 404 });

  const task = await prisma.task.findUnique({ where: { id: attachment.taskId } });
  if (!task) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

  const access = getTaskAccess(taskAccessUserFromSession(session.user as any), task);

  if (!access.canUpload) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const actorId = (session.user as any).id as string;
  await deleteStoredFile(attachment.cloudStoragePath);
  await prisma.attachment.delete({ where: { id } });

  await notifyTaskStakeholders({
    task: taskNotifySnapshot(task),
    actorId,
    type: NOTIFICATION_TYPES.ATTACHMENT,
    payload: { action: 'removed', fileName: attachment.fileName },
  });

  return NextResponse.json({ success: true });
}
