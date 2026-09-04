export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';
import { publishLive } from '@/lib/live-events';
import {
  isValidHttpUrl,
  normalizeProductUrl,
  parseDepartmentIds,
  teamProductInclude,
} from '@/lib/team-products';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as { role?: string; isSuperAdmin?: boolean })) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.teamProduct.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const body = await req.json();
  const data: {
    title?: string;
    description?: string | null;
    url?: string;
    iconKey?: string;
    sortOrder?: number;
    isActive?: boolean;
  } = {};

  if (body.title !== undefined) {
    const title = String(body.title).trim();
    if (!title) return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    data.title = title;
  }
  if (body.description !== undefined) {
    const description = String(body.description).trim();
    data.description = description || null;
  }
  if (body.url !== undefined) {
    const url = normalizeProductUrl(String(body.url));
    if (!url || !isValidHttpUrl(url)) {
      return NextResponse.json({ error: 'Valid http(s) URL is required' }, { status: 400 });
    }
    data.url = url;
  }
  if (body.iconKey !== undefined) {
    data.iconKey = String(body.iconKey).trim() || 'link';
  }
  if (body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) {
    data.sortOrder = Number(body.sortOrder);
  }
  if (body.isActive !== undefined) {
    data.isActive = Boolean(body.isActive);
  }

  let departmentIds: string[] | undefined;
  if (body.departmentIds !== undefined) {
    departmentIds = parseDepartmentIds(body.departmentIds);
    if (departmentIds.length > 0) {
      const count = await prisma.department.count({ where: { id: { in: departmentIds } } });
      if (count !== departmentIds.length) {
        return NextResponse.json({ error: 'One or more departments not found' }, { status: 400 });
      }
    }
  }

  const product = await prisma.$transaction(async (tx) => {
    if (departmentIds !== undefined) {
      await tx.teamProductDepartment.deleteMany({ where: { productId: id } });
      if (departmentIds.length > 0) {
        await tx.teamProductDepartment.createMany({
          data: departmentIds.map((departmentId) => ({ productId: id, departmentId })),
        });
      }
    }
    return tx.teamProduct.update({
      where: { id },
      data,
      include: teamProductInclude,
    });
  });

  publishLive({ topic: 'products', actorId: (session.user as { id: string }).id });
  return NextResponse.json(product);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as { role?: string; isSuperAdmin?: boolean })) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.teamProduct.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await prisma.teamProduct.delete({ where: { id } });
  publishLive({ topic: 'products', actorId: (session.user as { id: string }).id });
  return NextResponse.json({ success: true });
}
