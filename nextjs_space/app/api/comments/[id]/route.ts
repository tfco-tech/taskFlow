export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';
import { publishLive } from '@/lib/live-events';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';
import { resolveMentionUserIds } from '@/lib/mentions-server';
import { getFileUrl } from '@/lib/file-storage';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const { text } = await req.json();

  if (!text?.trim()) {
    return NextResponse.json({ error: 'Текст коментаря обовʼязковий' }, { status: 400 });
  }

  const existing = await prisma.comment.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Коментар не знайдено' }, { status: 404 });

  const myId = (session.user as any).id;
  if (existing.authorId !== myId) {
    return NextResponse.json({ error: 'Можна редагувати лише власні коментарі' }, { status: 403 });
  }

  const trimmed = text.trim();
  const comment = await prisma.comment.update({
    where: { id },
    data: { text: trimmed },
    include: {
      author: { select: { id: true, name: true, login: true } },
      attachments: true,
    },
  });
  publishLive({ topic: 'task', taskId: existing.taskId, actorId: myId });

  if (trimmed !== existing.text) {
    const task = await prisma.task.findUnique({ where: { id: existing.taskId } });
    if (task) {
      const mentionedIds = await resolveMentionUserIds(trimmed, myId);
      if (mentionedIds.length > 0) {
        await notifyTaskStakeholders({
          task: taskNotifySnapshot(task),
          actorId: myId,
          type: NOTIFICATION_TYPES.MENTION,
          payload: { preview: trimmed.slice(0, 120), source: 'comment' },
          extraUserIds: mentionedIds,
          onlyExtra: true,
        });
      }
    }
  }

  const withUrls = {
    ...comment,
    attachments: await Promise.all(
      comment.attachments.map(async (a) => ({
        ...a,
        url: await getFileUrl(a.cloudStoragePath, a.contentType, a.isPublic),
      })),
    ),
  };

  return NextResponse.json(withUrls);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const existing = await prisma.comment.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Коментар не знайдено' }, { status: 404 });

  const myId = (session.user as any).id;
  const role = (session.user as any).role;
  if (existing.authorId !== myId && !hasAdminAccess(session.user as any) && role !== 'HEAD') {
    return NextResponse.json({ error: 'Немає прав видалити цей коментар' }, { status: 403 });
  }

  await prisma.comment.delete({ where: { id } });
  publishLive({ topic: 'task', taskId: existing.taskId, actorId: myId });
  return NextResponse.json({ success: true });
}
