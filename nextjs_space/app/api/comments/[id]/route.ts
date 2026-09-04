export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';
import { publishLive } from '@/lib/live-events';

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
  // Only the author can edit their own comment.
  if (existing.authorId !== myId) {
    return NextResponse.json({ error: 'Можна редагувати лише власні коментарі' }, { status: 403 });
  }

  const comment = await prisma.comment.update({
    where: { id },
    data: { text: text.trim() },
    include: { author: { select: { id: true, name: true } } },
  });
  publishLive({ topic: 'task', taskId: existing.taskId, actorId: myId });
  return NextResponse.json(comment);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const existing = await prisma.comment.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Коментар не знайдено' }, { status: 404 });

  const myId = (session.user as any).id;
  const role = (session.user as any).role;
  // Author can delete own comment; ADMIN and HEAD can moderate any comment.
  if (existing.authorId !== myId && !hasAdminAccess(session.user as any) && role !== 'HEAD') {
    return NextResponse.json({ error: 'Немає прав видалити цей коментар' }, { status: 403 });
  }

  await prisma.comment.delete({ where: { id } });
  publishLive({ topic: 'task', taskId: existing.taskId, actorId: myId });
  return NextResponse.json({ success: true });
}
