export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { publishLive } from '@/lib/live-events';
import {
  canManageNews,
  clampUrgentInterval,
  newsInclude,
  parseDepartmentIds,
  parseExpiresAt,
} from '@/lib/news';

type SessionUser = {
  id: string;
  role?: string;
  isSuperAdmin?: boolean;
};

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !canManageNews(session.user as SessionUser)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.news.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const body = await req.json();
  const data: {
    title?: string;
    content?: string;
    isActive?: boolean;
    isUrgent?: boolean;
    urgentIntervalMinutes?: number;
    expiresAt?: Date | null;
  } = {};

  if (body.title !== undefined) {
    const title = String(body.title).trim();
    if (!title) return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    data.title = title;
  }
  if (body.content !== undefined) {
    const content = String(body.content).trim();
    if (!content) return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    data.content = content;
  }
  if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
  if (body.isUrgent !== undefined) data.isUrgent = Boolean(body.isUrgent);
  if (body.urgentIntervalMinutes !== undefined || body.isUrgent) {
    data.urgentIntervalMinutes = clampUrgentInterval(
      body.urgentIntervalMinutes ?? existing.urgentIntervalMinutes,
    );
  }
  if (body.expiresAt !== undefined) {
    const expiresAt = parseExpiresAt(body.expiresAt);
    if (body.expiresAt !== null && body.expiresAt !== '' && expiresAt === null) {
      return NextResponse.json({ error: 'Invalid expiresAt' }, { status: 400 });
    }
    data.expiresAt = expiresAt ?? null;
  }

  let departmentIds: string[] | undefined;
  if (body.departmentIds !== undefined) {
    departmentIds = parseDepartmentIds(body.departmentIds);
    if (departmentIds.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one department' },
        { status: 400 },
      );
    }
    const count = await prisma.department.count({ where: { id: { in: departmentIds } } });
    if (count !== departmentIds.length) {
      return NextResponse.json({ error: 'One or more departments not found' }, { status: 400 });
    }
  }

  const news = await prisma.$transaction(async (tx) => {
    if (departmentIds !== undefined) {
      await tx.newsDepartment.deleteMany({ where: { newsId: id } });
      await tx.newsDepartment.createMany({
        data: departmentIds.map((departmentId) => ({ newsId: id, departmentId })),
      });
    }
    return tx.news.update({
      where: { id },
      data,
      include: newsInclude,
    });
  });

  publishLive({ topic: 'news', actorId: (session.user as SessionUser).id });
  return NextResponse.json(news);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !canManageNews(session.user as SessionUser)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.news.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await prisma.news.delete({ where: { id } });
  publishLive({ topic: 'news', actorId: (session.user as SessionUser).id });
  return NextResponse.json({ success: true });
}
