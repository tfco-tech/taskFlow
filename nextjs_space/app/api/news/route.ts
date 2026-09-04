export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { publishLive } from '@/lib/live-events';
import {
  accessibleNewsWhere,
  canManageNews,
  clampUrgentInterval,
  DEFAULT_URGENT_INTERVAL_MINUTES,
  newsInclude,
  parseDepartmentIds,
  parseExpiresAt,
} from '@/lib/news';

type SessionUser = {
  id: string;
  role?: string;
  isSuperAdmin?: boolean;
  departmentId?: string | null;
};

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const user = session.user as SessionUser;
  const manage = req.nextUrl.searchParams.get('manage') === '1';

  if (manage && !canManageNews(user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const items = await prisma.news.findMany({
    where: manage ? undefined : accessibleNewsWhere(user.departmentId),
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

  return NextResponse.json(
    items.map((item) => ({
      ...item,
      isRead: readSet.has(item.id),
    })),
  );
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !canManageNews(session.user as SessionUser)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json();
  const title = String(body.title ?? '').trim();
  const content = String(body.content ?? '').trim();
  const isActive = body.isActive !== false;
  const isUrgent = Boolean(body.isUrgent);
  const urgentIntervalMinutes = isUrgent
    ? clampUrgentInterval(body.urgentIntervalMinutes)
    : DEFAULT_URGENT_INTERVAL_MINUTES;
  const expiresAt = parseExpiresAt(body.expiresAt);
  const departmentIds = parseDepartmentIds(body.departmentIds);

  if (!title) return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  if (!content) return NextResponse.json({ error: 'Content is required' }, { status: 400 });
  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== '' && expiresAt === null) {
    return NextResponse.json({ error: 'Invalid expiresAt' }, { status: 400 });
  }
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

  const authorId = (session.user as SessionUser).id;
  const news = await prisma.news.create({
    data: {
      title,
      content,
      isActive,
      isUrgent,
      urgentIntervalMinutes,
      expiresAt: expiresAt ?? null,
      authorId,
      departments: {
        create: departmentIds.map((departmentId) => ({ departmentId })),
      },
    },
    include: newsInclude,
  });

  publishLive({ topic: 'news', actorId: authorId });
  return NextResponse.json(news);
}
