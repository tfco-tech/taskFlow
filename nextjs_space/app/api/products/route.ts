export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';
import { publishLive } from '@/lib/live-events';
import {
  accessibleProductsWhere,
  isValidHttpUrl,
  normalizeProductUrl,
  parseDepartmentIds,
  teamProductInclude,
} from '@/lib/team-products';

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const user = session.user as {
    id: string;
    role?: string;
    isSuperAdmin?: boolean;
    departmentId?: string | null;
  };
  const isAdmin = hasAdminAccess(user);
  const manage = req.nextUrl.searchParams.get('manage') === '1';

  if (manage && !isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const products = await prisma.teamProduct.findMany({
    where: manage ? undefined : accessibleProductsWhere(user.departmentId),
    include: teamProductInclude,
    orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
  });

  return NextResponse.json(products);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as { role?: string; isSuperAdmin?: boolean })) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json();
  const title = String(body.title ?? '').trim();
  const description = body.description != null ? String(body.description).trim() : '';
  const url = normalizeProductUrl(String(body.url ?? ''));
  const iconKey = String(body.iconKey ?? 'link').trim() || 'link';
  const sortOrder = Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0;
  const isActive = body.isActive !== false;
  const departmentIds = parseDepartmentIds(body.departmentIds);

  if (!title) return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  if (!url || !isValidHttpUrl(url)) {
    return NextResponse.json({ error: 'Valid http(s) URL is required' }, { status: 400 });
  }

  if (departmentIds.length > 0) {
    const count = await prisma.department.count({ where: { id: { in: departmentIds } } });
    if (count !== departmentIds.length) {
      return NextResponse.json({ error: 'One or more departments not found' }, { status: 400 });
    }
  }

  const product = await prisma.teamProduct.create({
    data: {
      title,
      description: description || null,
      url,
      iconKey,
      sortOrder,
      isActive,
      departments: departmentIds.length
        ? { create: departmentIds.map((departmentId) => ({ departmentId })) }
        : undefined,
    },
    include: teamProductInclude,
  });

  publishLive({ topic: 'products', actorId: (session.user as { id: string }).id });
  return NextResponse.json(product);
}
