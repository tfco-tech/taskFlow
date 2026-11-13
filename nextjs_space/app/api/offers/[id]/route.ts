export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { deleteStoredFile } from '@/lib/file-storage';
import { getOfferAccess, offerAccessInclude, resolveOfferAccessUser } from '@/lib/offer-access';
import { usersWithOfferRoleWhere } from '@/lib/offer-roles';
import { offerDetailInclude, parseOfferFields, serializeOfferDetail } from '@/lib/offer-api';
import { OFFER_NOTIFICATION_TYPES, notifyOfferStakeholders, offerNotifySnapshot, publishOfferLive } from '@/lib/offer-notifications';

type Ctx = { params: Promise<{ id: string }> };

async function load(req: Ctx) {
  const session = await auth();
  if (!session?.user) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) return { res: NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 }) };
  const { id } = await req.params;
  const request = await prisma.offerRequest.findUnique({ where: { id }, include: offerAccessInclude });
  if (!request) return { res: NextResponse.json({ error: 'Заявку не знайдено' }, { status: 404 }) };
  const access = getOfferAccess(user, request);
  if (!access.canView) return { res: NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 }) };
  return { user, request, access };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const l = await load(ctx);
  if (l.res) return l.res;
  const full = await prisma.offerRequest.findUniqueOrThrow({ where: { id: l.request.id }, include: offerDetailInclude });
  const data = await serializeOfferDetail(full);
  // Slack / Telegram contacts are for the Affiliate Manager handling the request.
  const buyer = l.access.isManager
    ? full.buyer
    : { id: full.buyer.id, name: full.buyer.name, login: full.buyer.login, department: full.buyer.department };
  return NextResponse.json({ ...data, buyer, access: l.access });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const l = await load(ctx);
  if (l.res) return l.res;
  if (!l.access.canEdit) return NextResponse.json({ error: 'Редагування недоступне на цьому етапі' }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { data, error } = parseOfferFields(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  // Only managers (re)assign the handling AM.
  if (l.access.isManager && Object.prototype.hasOwnProperty.call(body, 'managerId')) {
    const managerId = typeof body.managerId === 'string' && body.managerId ? body.managerId : null;
    if (managerId) {
      const m = await prisma.user.findFirst({
        where: { id: managerId, OR: [usersWithOfferRoleWhere('AFFILIATE'), { role: 'ADMIN' }, { isSuperAdmin: true }] },
        select: { id: true },
      });
      if (!m) return NextResponse.json({ error: 'Користувач не є Affiliate Manager' }, { status: 400 });
    }
    data.managerId = managerId;
  }

  const nextTitle = 'offerName' in data ? String(data.offerName ?? '') : l.request.offerName;
  const nextNotes = 'notes' in data ? data.notes : l.request.notes;
  if (!nextTitle.trim() && !String(nextNotes ?? '').trim()) {
    return NextResponse.json({ error: 'Заповніть заголовок або опис заявки' }, { status: 400 });
  }

  const changed = Object.keys(data).filter((k) => {
    const before = (l.request as Record<string, unknown>)[k];
    const after = (data as Record<string, unknown>)[k];
    return JSON.stringify(before ?? null) !== JSON.stringify(after ?? null);
  });
  if (changed.length === 0) return NextResponse.json({ ok: true, changed: [] });

  const updated = await prisma.offerRequest.update({ where: { id: l.request.id }, data });
  const assignedNow = changed.includes('managerId') && updated.managerId;

  await notifyOfferStakeholders({
    request: offerNotifySnapshot(updated),
    actorId: l.user.id,
    type: OFFER_NOTIFICATION_TYPES.OFFER_UPDATED,
    payload: { fields: changed },
    extraUserIds: assignedNow ? [updated.managerId as string] : [],
  });
  return NextResponse.json({ ok: true, changed });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const l = await load(ctx);
  if (l.res) return l.res;
  if (!l.access.canDelete) return NextResponse.json({ error: 'Видалення недоступне' }, { status: 403 });

  const files = await prisma.offerRequestAttachment.findMany({
    where: { requestId: l.request.id },
    select: { cloudStoragePath: true },
  });
  await prisma.offerRequest.delete({ where: { id: l.request.id } });
  await Promise.allSettled(files.map((f) => deleteStoredFile(f.cloudStoragePath)));
  publishOfferLive({ offerId: l.request.id, actorId: l.user.id });
  return NextResponse.json({ ok: true });
}
