export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { resolveOfferAccessUser } from '@/lib/offer-access';
import { isOfferManager } from '@/lib/offer-stages';
import { usersWithOfferRoleWhere } from '@/lib/offer-roles';

const select = { id: true, name: true, login: true } as const;

/**
 * People relevant to offer requests: Affiliate Managers (assignment, mentions) and,
 * for managers only, buyers (filing on behalf of a buyer).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });

  const managers = await prisma.user.findMany({
    where: { isActive: true, ...usersWithOfferRoleWhere('AFFILIATE') },
    select,
    orderBy: { name: 'asc' },
  });
  // Buyer filter: managers and observers (managers may also file on behalf of a buyer).
  const buyers = isOfferManager(user) || user.canViewAllOffers
    ? await prisma.user.findMany({
        where: { isActive: true, ...usersWithOfferRoleWhere('BUYER') },
        select,
        orderBy: { name: 'asc' },
      })
    : [];
  return NextResponse.json({ managers, buyers });
}
