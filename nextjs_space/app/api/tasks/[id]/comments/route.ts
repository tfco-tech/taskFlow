export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/file-storage';
import { getTaskAccess, taskAccessUserFromSession } from '@/lib/task-access';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';
import { resolveMentionUserIds } from '@/lib/mentions-server';

type AttachmentInput = {
  fileName: string;
  contentType: string;
  cloudStoragePath: string;
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const body = await req.json();
  const text = typeof body.text === 'string' ? body.text : '';
  const attachmentInputs: AttachmentInput[] = Array.isArray(body.attachments) ? body.attachments : [];

  if (!text.trim() && attachmentInputs.length === 0) {
    return NextResponse.json({ error: 'Текст коментаря або вкладення обовʼязкові' }, { status: 400 });
  }

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

  const access = getTaskAccess(taskAccessUserFromSession(session.user as any), task);
  if (!access.canView) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const authorId = (session.user as any).id as string;
  const trimmed = text.trim() || ' ';

  const comment = await prisma.comment.create({
    data: {
      text: trimmed,
      taskId: id,
      authorId,
      attachments:
        attachmentInputs.length > 0
          ? {
              create: attachmentInputs.map((a) => ({
                fileName: a.fileName,
                contentType: a.contentType || 'application/octet-stream',
                cloudStoragePath: a.cloudStoragePath,
                isPublic: false,
                taskId: id,
                uploadedById: authorId,
              })),
            }
          : undefined,
    },
    include: {
      author: { select: { id: true, name: true, login: true } },
      attachments: true,
    },
  });

  const snapshot = taskNotifySnapshot(task);

  await notifyTaskStakeholders({
    task: snapshot,
    actorId: authorId,
    type: NOTIFICATION_TYPES.COMMENT,
    payload: { preview: trimmed.slice(0, 120) },
  });

  const mentionedIds = await resolveMentionUserIds(trimmed, authorId);
  if (mentionedIds.length > 0) {
    await notifyTaskStakeholders({
      task: snapshot,
      actorId: authorId,
      type: NOTIFICATION_TYPES.MENTION,
      payload: { preview: trimmed.slice(0, 120), source: 'comment' },
      extraUserIds: mentionedIds,
      onlyExtra: true,
    });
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
