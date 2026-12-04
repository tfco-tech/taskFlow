export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { publishLive } from '@/lib/live-events';
import { accessibleNewsWhere, newsInclude } from '@/lib/news';

type SessionUser = {
  id: string;
  departmentId?: string | null;
};

/** Unread + urgent alerts for login / interval popups. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const user = session.user as SessionUser;
  const where = accessibleNewsWhere(user.departmentId);

  const items = await prisma.news.findMany({
    where,
    include: newsInclude,
    orderBy: [{ isUrgent: 'desc' }, { createdAt: 'desc' }],
  });

  const reads = await prisma.newsRead.findMany({
    where: {
      userId: user.id,
      newsId: { in: items.map((n) => n.id) },
    },
    select: { newsId: true },
  });
  const readSet = new Set(reads.map((r) => r.newsId));

  const withRead = items.map((item) => ({
    ...item,
    isRead: readSet.has(item.id),
  }));

  return NextResponse.json({
    unread: withRead.filter((n) => !n.isRead),
    urgent: withRead.filter((n) => n.isUrgent),
    unreadCount: withRead.filter((n) => !n.isRead).length,
  });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const user = session.user as SessionUser;
  const body = await req.json();
  const newsIds: string[] = Array.isArray(body.newsIds)
    ? [...new Set<string>(body.newsIds.map((id: unknown) => String(id).trim()).filter(Boolean))]
    : body.newsId
      ? [String(body.newsId).trim()].filter(Boolean)
      : [];

  if (newsIds.length === 0) {
    return NextResponse.json({ error: 'newsId or newsIds required' }, { status: 400 });
  }

  const visible = await prisma.news.findMany({
    where: {
      AND: [{ id: { in: newsIds } }, accessibleNewsWhere(user.departmentId)],
    },
    select: { id: true },
  });
  const allowedIds = visible.map((n) => n.id);
  if (allowedIds.length === 0) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  await prisma.newsRead.createMany({
    data: allowedIds.map((newsId) => ({ newsId, userId: user.id })),
    skipDuplicates: true,
  });

  publishLive({ topic: 'news', actorId: user.id, userIds: [user.id] });
  return NextResponse.json({ success: true, marked: allowedIds.length });
}
