export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';
import { publishLive } from '@/lib/live-events';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }
  const { id } = await params;
  const { name, headId } = await req.json();

  try {
    const dept = await prisma.department.update({
      where: { id },
      data: { name, headId: headId || null },
      include: { head: { select: { id: true, name: true, email: true } } },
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
