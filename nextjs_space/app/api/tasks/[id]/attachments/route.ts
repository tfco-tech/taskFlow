export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/file-storage';
import { getTaskAccess, taskAccessUserFromSession } from '@/lib/task-access';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';

async function assertTaskViewAccess(taskId: string, session: { user: { id: string; role: string; departmentId?: string | null } }) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return { error: NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 }) };
  const access = getTaskAccess(taskAccessUserFromSession(session.user as any), task);
  if (!access.canView) {
    return { error: NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 }) };
  }
  return { task, access };
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const check = await assertTaskViewAccess(id, session);
  if (check.error) return check.error;
  if (!check.access?.canUpload) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const { fileName, contentType, cloudStoragePath, isPublic } = await req.json();
  const actorId = (session.user as any).id as string;

  const attachment = await prisma.attachment.create({
    data: {
      fileName,
      contentType,
      cloudStoragePath: cloudStoragePath,
      isPublic: isPublic ?? false,
      taskId: id,
      uploadedById: actorId,
    },
  });

  if (check.task) {
    await notifyTaskStakeholders({
      task: taskNotifySnapshot(check.task),
      actorId,
      type: NOTIFICATION_TYPES.ATTACHMENT,
      payload: { action: 'added', fileName },
    });
  }

  return NextResponse.json(attachment);
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const check = await assertTaskViewAccess(id, session);
  if (check.error) return check.error;

  const attachments = await prisma.attachment.findMany({
    where: { taskId: id, commentId: null },
    orderBy: { createdAt: 'desc' },
  });

  const withUrls = await Promise.all(
    attachments.map(async (a: any) => ({
      ...a,
      url: await getFileUrl(a.cloudStoragePath, a.contentType, a.isPublic),
    }))
  );
  return NextResponse.json(withUrls);
}
