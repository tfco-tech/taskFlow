export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { deleteStoredFile } from '@/lib/file-storage';
import { getOfferAccess, offerAccessInclude, resolveOfferAccessUser } from '@/lib/offer-access';
import { parseAttachmentInputs, withFileUrl } from '@/lib/offer-api';
import { publishOfferLive } from '@/lib/offer-notifications';

async function load(params: Promise<{ id: string }>) {
  const session = await auth();
  if (!session?.user) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  const user = await resolveOfferAccessUser(session.user as any);
  if (!user) return { res: NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 }) };
  const { id } = await params;
  const request = await prisma.offerRequest.findUnique({ where: { id }, include: offerAccessInclude });
  if (!request) return { res: NextResponse.json({ error: 'Заявку не знайдено' }, { status: 404 }) };
  const access = getOfferAccess(user, request);
  if (!access.canView) return { res: NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 }) };
  return { user, request, access };
}

/** Register files already uploaded via /api/upload as request attachments. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if (l.res) return l.res;
  if (!l.access.canComment) return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const items = parseAttachmentInputs(Array.isArray(body) ? body : body.attachments ?? [body]);
  if (items.length === 0) return NextResponse.json({ error: 'Файл не передано' }, { status: 400 });

  const created = await prisma.$transaction(
    items.map((a) =>
      prisma.offerRequestAttachment.create({ data: { ...a, requestId: l.request.id, uploadedById: l.user.id } }),
    ),
  );
  publishOfferLive({ offerId: l.request.id, actorId: l.user.id });
  return NextResponse.json(await Promise.all(created.map(withFileUrl)));
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if (l.res) return l.res;
  const attachmentId = req.nextUrl.searchParams.get('attachmentId');
  const att = attachmentId
    ? await prisma.offerRequestAttachment.findFirst({ where: { id: attachmentId, requestId: l.request.id } })
    : null;
  if (!att) return NextResponse.json({ error: 'Файл не знайдено' }, { status: 404 });
  if (!l.access.isManager && att.uploadedById !== l.user.id) {
    return NextResponse.json({ error: 'Видаляти можна лише свої файли' }, { status: 403 });
  }
  await prisma.offerRequestAttachment.delete({ where: { id: att.id } });
  await deleteStoredFile(att.cloudStoragePath).catch(() => undefined);
  publishOfferLive({ offerId: l.request.id, actorId: l.user.id });
  return NextResponse.json({ ok: true });
}
