export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { parseOfferRoleInput } from '@/lib/offer-roles';
import { hasAdminAccess } from '@/lib/admin-access';
import { publishLive } from '@/lib/live-events';
import { normalizeSlackListId } from '@/lib/slack-lists';

const publicDepartmentSelect = {
  id: true,
  name: true,
  headId: true,
  head: { select: { id: true, name: true, email: true } },
  _count: { select: { employees: true, tasks: true } },
  createdAt: true,
  updatedAt: true,
} as const;

const adminDepartmentSelect = {
  ...publicDepartmentSelect,
  slackChannelId: true,
  slackListId: true,
  forBuyerSlackRouting: true,
  offerRole: true,
  offerShareRequests: true,
} as const;

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const isAdmin = hasAdminAccess(session.user as any);
  const departments = await prisma.department.findMany({
    select: isAdmin ? adminDepartmentSelect : publicDepartmentSelect,
    orderBy: { name: 'asc' },
  });
  return NextResponse.json(departments);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const { name, headId, slackChannelId, slackListId, forBuyerSlackRouting, offerRole, offerShareRequests } = await req.json();
  if (!name) return NextResponse.json({ error: 'Назва обовʼязкова' }, { status: 400 });

  try {
    const dept = await prisma.department.create({
      data: {
        name,
        headId: headId || null,
        slackChannelId: typeof slackChannelId === 'string' ? slackChannelId.trim() : '',
        slackListId:
          typeof slackListId === 'string' ? normalizeSlackListId(slackListId) : '',
        forBuyerSlackRouting: !!forBuyerSlackRouting,
        offerRole: parseOfferRoleInput(offerRole) ?? null,
        offerShareRequests: !!offerShareRequests,
      },
      select: adminDepartmentSelect,
    });
    publishLive({ topic: 'departments', actorId: (session.user as any).id });
    publishLive({ topic: 'org', actorId: (session.user as any).id });
    return NextResponse.json(dept);
  } catch (e: any) {
    if (e?.code === 'P2002') {
      return NextResponse.json({ error: 'Відділ з такою назвою вже існує' }, { status: 400 });
    }
    return NextResponse.json({ error: e?.message ?? 'Помилка' }, { status: 500 });
  }
}
