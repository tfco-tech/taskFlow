export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { resolveMentionUserIds } from '@/lib/mentions-server';
import { getOfferAccess, offerAccessInclude, resolveOfferAccessUser } from '@/lib/offer-access';
import { usersWithOfferRoleWhere } from '@/lib/offer-roles';
import { parseAttachmentInputs, withFileUrl } from '@/lib/offer-api';
import { OFFER_NOTIFICATION_TYPES, notifyOfferStakeholders, offerNotifySnapshot } from '@/lib/offer-notifications';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  const { id } = await params;
  const request = await prisma.offerRequest.findUnique({ where: { id }, include: offerAccessInclude });
  if (!request) return NextResponse.json({ error: 'Заявку не знайдено' }, { status: 404 });
  if (!getOfferAccess(user, request).canComment) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 20000) : '';
  const attachments = parseAttachmentInputs(body.attachments);
  if (!text && attachments.length === 0) {
    return NextResponse.json({ error: 'Текст коментаря або вкладення обовʼязкові' }, { status: 400 });
  }

  const comment = await prisma.offerRequestComment.create({
    data: {
      text: text || ' ',
      requestId: id,
      authorId: user.id,
      attachments: attachments.length
        ? { create: attachments.map((a) => ({ ...a, requestId: id, uploadedById: user.id })) }
        : undefined,
    },
    include: { author: { select: { id: true, name: true, login: true } }, attachments: true },
  });
  // Touch the request so lists sorted by activity move it up.
  await prisma.offerRequest.update({ where: { id }, data: { updatedAt: new Date() } });

  const snapshot = offerNotifySnapshot(request);
  await notifyOfferStakeholders({
    request: snapshot,
    actorId: user.id,
    type: OFFER_NOTIFICATION_TYPES.OFFER_COMMENT,
    payload: { preview: text.slice(0, 120) },
  });
  const mentioned = text ? await resolveMentionUserIds(text, user.id) : [];
  if (mentioned.length > 0) {
    // Mentions only reach people who can open the request.
    const allowed = await prisma.user.findMany({
      where: {
        id: { in: mentioned },
        OR: [
          { id: request.buyerId },
          usersWithOfferRoleWhere('AFFILIATE'),
          usersWithOfferRoleWhere('OBSERVER'),
          { role: 'ADMIN' },
          { isSuperAdmin: true },
          // Buyers of a sharing department see their teammates' requests.
          ...(request.buyer?.departmentId
            ? [{ departmentId: request.buyer.departmentId, department: { offerShareRequests: true }, ...usersWithOfferRoleWhere('BUYER') }]
            : []),
        ],
      },
      select: { id: true },
    });
    if (allowed.length > 0) {
      await notifyOfferStakeholders({
        request: snapshot,
        actorId: user.id,
        type: OFFER_NOTIFICATION_TYPES.OFFER_MENTION,
        payload: { preview: text.slice(0, 120) },
        extraUserIds: allowed.map((u) => u.id),
        onlyExtra: true,
      });
    }
  }

  return NextResponse.json({ ...comment, attachments: await Promise.all(comment.attachments.map(withFileUrl)) });
}
