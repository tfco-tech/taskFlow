export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { parseOfferRoleInput } from '@/lib/offer-roles';
import { hasAdminAccess } from '@/lib/admin-access';
import { publishLive } from '@/lib/live-events';
import { normalizeSlackListId } from '@/lib/slack-lists';

const adminDepartmentSelect = {
  id: true,
  name: true,
  slackChannelId: true,
  slackListId: true,
  forBuyerSlackRouting: true,
  offerRole: true,
  offerShareRequests: true,
  headId: true,
  head: { select: { id: true, name: true, email: true } },
  _count: { select: { employees: true, tasks: true } },
  createdAt: true,
  updatedAt: true,
} as const;

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }
  const { id } = await params;
  const { name, headId, slackChannelId, slackListId, forBuyerSlackRouting, offerRole, offerShareRequests } = await req.json();

  const data: Record<string, unknown> = {};
  if (name !== undefined) data.name = name;
  if (headId !== undefined) data.headId = headId || null;
  if (slackChannelId !== undefined) {
    data.slackChannelId = typeof slackChannelId === 'string' ? slackChannelId.trim() : '';
  }
  if (slackListId !== undefined) {
    data.slackListId =
      typeof slackListId === 'string' ? normalizeSlackListId(slackListId) : '';
  }
  if (forBuyerSlackRouting !== undefined) {
    data.forBuyerSlackRouting = !!forBuyerSlackRouting;
  }
  if (offerRole !== undefined) {
    const parsed = parseOfferRoleInput(offerRole);
    if (parsed === undefined) return NextResponse.json({ error: 'Невірна роль для заявок на офери' }, { status: 400 });
    data.offerRole = parsed;
  }
  if (offerShareRequests !== undefined) data.offerShareRequests = !!offerShareRequests;

  try {
    const dept = await prisma.department.update({
      where: { id },
      data,
      select: adminDepartmentSelect,
    });
    publishLive({ topic: 'departments', actorId: (session.user as any).id });
    publishLive({ topic: 'org', actorId: (session.user as any).id });
    return NextResponse.json(dept);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Помилка' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }
  const { id } = await params;

  try {
    await prisma.department.delete({ where: { id } });
    publishLive({ topic: 'departments', actorId: (session.user as any).id });
    publishLive({ topic: 'org', actorId: (session.user as any).id });
    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Помилка' }, { status: 500 });
  }
}
