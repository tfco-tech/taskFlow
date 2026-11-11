export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { defaultOfferManagerId, listAffiliateManagerIds, offerListScope, resolveOfferAccessUser } from '@/lib/offer-access';
import { offerListInclude, parseAttachmentInputs, parseOfferFields } from '@/lib/offer-api';
import { isOfferManager, isOfferStage, normalizeGeoList, OFFER_CLOSED_STAGES } from '@/lib/offer-stages';
import { OFFER_NOTIFICATION_TYPES, notifyOfferStakeholders, offerNotifySnapshot } from '@/lib/offer-notifications';

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });

  const sp = req.nextUrl.searchParams;
  const and: Prisma.OfferRequestWhereInput[] = [offerListScope(user)];

  const stages = (sp.get('stage') ?? '').split(',').filter(isOfferStage);
  if (stages.length) and.push({ stage: { in: stages } });
  if (sp.get('open') === '1') and.push({ stage: { notIn: [...OFFER_CLOSED_STAGES] } });

  const scope = sp.get('scope');
  if (scope === 'mine') {
    and.push(isOfferManager(user) ? { OR: [{ managerId: user.id }, { buyerId: user.id }] } : { buyerId: user.id });
  } else if (scope === 'unassigned') {
    and.push({ managerId: null });
  }
  const buyerId = sp.get('buyerId');
  if (buyerId) and.push({ buyerId });
  const managerId = sp.get('managerId');
  if (managerId) and.push({ managerId });
  const geo = normalizeGeoList(sp.get('geo') ?? '');
  if (geo.length) and.push({ geo: { hasSome: geo } });

  const q = sp.get('q')?.trim();
  if (q) {
    const num = Number(q.replace(/^(OR-|#)/i, ''));
    const or: Prisma.OfferRequestWhereInput[] = [
      { offerName: { contains: q, mode: 'insensitive' } },
      { notes: { contains: q, mode: 'insensitive' } },
      { buyer: { name: { contains: q, mode: 'insensitive' } } },
      { buyer: { login: { contains: q, mode: 'insensitive' } } },
    ];
    if (Number.isInteger(num) && num > 0) or.push({ number: num });
    and.push({ OR: or });
  }

  const rows = await prisma.offerRequest.findMany({
    where: { AND: and },
    include: offerListInclude,
    orderBy: [{ updatedAt: 'desc' }],
    take: 500,
  });
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { data, error } = parseOfferFields({ ...body, offerName: body.offerName ?? '' });
  if (error) return NextResponse.json({ error }, { status: 400 });
  const offerName = data.offerName as string;
  const geo = (data.geo as string[] | undefined) ?? [];

  // Duplicate guard: an open request for the same offer with an overlapping GEO.
  if (!body.force) {
    const duplicates = await prisma.offerRequest.findMany({
      where: {
        offerName: { equals: offerName, mode: 'insensitive' },
        stage: { notIn: [...OFFER_CLOSED_STAGES] },
        ...(geo.length ? { geo: { hasSome: geo } } : {}),
      },
      select: { id: true, number: true, offerName: true, geo: true, stage: true, buyer: { select: { name: true, login: true } } },
      take: 5,
    });
    if (duplicates.length > 0) {
      return NextResponse.json({ error: 'duplicate', duplicates }, { status: 409 });
    }
  }

  const attachments = parseAttachmentInputs(body.attachments);
  // A manager may file a request on behalf of a buyer.
  const buyerId =
    isOfferManager(user) && typeof body.buyerId === 'string' && body.buyerId ? body.buyerId : user.id;

  // New requests go to the head of the Affiliate department by default.
  const managerId = await defaultOfferManagerId();

  const created = await prisma.offerRequest.create({
    data: {
      ...data,
      offerName,
      geo,
      buyerId,
      managerId,
      stageLogs: { create: { toStage: 'NEW', actorId: user.id } },
      attachments: attachments.length
        ? { create: attachments.map((a) => ({ ...a, uploadedById: user.id })) }
        : undefined,
    },
    include: offerListInclude,
  });

  await notifyOfferStakeholders({
    request: offerNotifySnapshot(created),
    actorId: user.id,
    type: OFFER_NOTIFICATION_TYPES.OFFER_CREATED,
    // Every Affiliate Manager hears about new requests, not only the default assignee.
    extraUserIds: await listAffiliateManagerIds(),
  });

  return NextResponse.json(created, { status: 201 });
}
