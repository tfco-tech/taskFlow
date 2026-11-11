export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getOfferAccess, offerAccessInclude, resolveOfferAccessUser } from '@/lib/offer-access';
import { isOfferStage } from '@/lib/offer-stages';
import { OFFER_NOTIFICATION_TYPES, notifyOfferStakeholders, offerNotifySnapshot } from '@/lib/offer-notifications';

/** Move a request to another stage (Affiliate Manager / admin only). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  const { id } = await params;
  const request = await prisma.offerRequest.findUnique({ where: { id }, include: offerAccessInclude });
  if (!request) return NextResponse.json({ error: 'Заявку не знайдено' }, { status: 404 });
  const access = getOfferAccess(user, request);
  if (!access.canChangeStage) {
    return NextResponse.json({ error: 'Змінювати етап може лише Affiliate Manager' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const toStage = body.toStage;
  if (!isOfferStage(toStage)) return NextResponse.json({ error: 'Невірний етап' }, { status: 400 });
  if (toStage === request.stage) return NextResponse.json({ ok: true, unchanged: true });
  const rejectReason =
    toStage === 'REJECTED' && typeof body.rejectReason === 'string' ? body.rejectReason.trim().slice(0, 5000) : '';

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    // Optimistic check: the stage must not have changed since we read it.
    const res = await tx.offerRequest.updateMany({
      where: { id, stage: request.stage },
      data: {
        stage: toStage,
        stageChangedAt: now,
        staleReminderSentAt: null,
        rejectReason: toStage === 'REJECTED' ? rejectReason || null : null,
        // The first manager who moves an unassigned request takes it.
        ...(!request.managerId ? { managerId: user.id } : {}),
      },
    });
    if (res.count === 0) return null;
    await tx.offerRequestStageLog.create({
      data: { requestId: id, fromStage: request.stage, toStage, actorId: user.id, comment: rejectReason || null },
    });
    return tx.offerRequest.findUniqueOrThrow({ where: { id } });
  });
  if (!updated) {
    return NextResponse.json({ error: 'Етап уже змінено іншим користувачем — оновіть сторінку' }, { status: 409 });
  }

  await notifyOfferStakeholders({
    request: offerNotifySnapshot(updated),
    actorId: user.id,
    type: OFFER_NOTIFICATION_TYPES.OFFER_STAGE,
    payload: {
      stage: toStage,
      previousStage: request.stage,
      ...(rejectReason ? { rejectReason: rejectReason.slice(0, 300) } : {}),
    },
  });

  return NextResponse.json(updated);
}
