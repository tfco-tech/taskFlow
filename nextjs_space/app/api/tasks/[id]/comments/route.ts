export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getTaskAccess, taskAccessUserFromSession } from '@/lib/task-access';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const { text } = await req.json();

  if (!text?.trim()) {
    return NextResponse.json({ error: 'Текст коментаря обовʼязковий' }, { status: 400 });
  }

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

  const access = getTaskAccess(taskAccessUserFromSession(session.user as any), task);
  if (!access.canView) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const authorId = (session.user as any).id as string;
  const comment = await prisma.comment.create({
    data: {
      text: text.trim(),
      taskId: id,
      authorId,
    },
    include: { author: { select: { id: true, name: true } } },
  });

  await notifyTaskStakeholders({
    task: taskNotifySnapshot(task),
    actorId: authorId,
    type: NOTIFICATION_TYPES.COMMENT,
    payload: { preview: text.trim().slice(0, 120) },
  });

  return NextResponse.json(comment);
}
