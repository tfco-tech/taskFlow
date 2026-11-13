import { Prisma } from '@prisma/client';
import { getFileUrl } from '@/lib/file-storage';
import { normalizeGeoList } from '@/lib/offer-stages';

const userSelect = { id: true, name: true, login: true } as const;

export const offerListInclude = {
  buyer: { select: userSelect },
  manager: { select: userSelect },
  _count: { select: { comments: true, attachments: true } },
} satisfies Prisma.OfferRequestInclude;

/** Buyer contacts for the Affiliate Manager; stripped for everyone else (see GET /api/offers/[id]). */
const buyerContactSelect = {
  ...userSelect,
  slackId: true,
  slackName: true,
  telegram: true,
  department: { select: { id: true, name: true } },
} as const;

export const offerDetailInclude = {
  buyer: { select: buyerContactSelect },
  manager: { select: userSelect },
  attachments: { where: { commentId: null }, orderBy: { createdAt: 'asc' } },
  comments: {
    orderBy: { createdAt: 'asc' },
    include: { author: { select: userSelect }, attachments: true },
  },
  stageLogs: { orderBy: { createdAt: 'asc' }, include: { actor: { select: userSelect } } },
} satisfies Prisma.OfferRequestInclude;

type StoredFile = { cloudStoragePath: string; contentType: string };

export async function withFileUrl<T extends StoredFile>(a: T): Promise<T & { url: string }> {
  return { ...a, url: await getFileUrl(a.cloudStoragePath, a.contentType, false) };
}

export async function serializeOfferDetail(
  r: Prisma.OfferRequestGetPayload<{ include: typeof offerDetailInclude }>,
) {
  return {
    ...r,
    attachments: await Promise.all(r.attachments.map(withFileUrl)),
    comments: await Promise.all(
      r.comments.map(async (c) => ({ ...c, attachments: await Promise.all(c.attachments.map(withFileUrl)) })),
    ),
  };
}

export type AttachmentInput = { fileName: string; contentType: string; cloudStoragePath: string };

export function parseAttachmentInputs(input: unknown): AttachmentInput[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((a) => a && typeof a.cloudStoragePath === 'string' && a.cloudStoragePath)
    .slice(0, 30)
    .map((a) => ({
      fileName: String(a.fileName || 'file').slice(0, 255),
      contentType: String(a.contentType || 'application/octet-stream'),
      cloudStoragePath: String(a.cloudStoragePath),
    }));
}

function optText(v: unknown, max = 500): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

/**
 * Editable request fields from a JSON body: optional title (`offerName`), GEO and description (`notes`).
 * Only keys present in the body are returned, so the same parser serves create and partial update.
 */
export function parseOfferFields(body: Record<string, unknown>): {
  data: Partial<Prisma.OfferRequestUncheckedCreateInput>;
  error?: string;
} {
  const data: Partial<Prisma.OfferRequestUncheckedCreateInput> = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);

  // Title is optional; the description carries the request.
  if (has('offerName')) data.offerName = optText(body.offerName, 200) ?? '';
  if (has('geo')) data.geo = normalizeGeoList(body.geo);
  if (has('notes')) data.notes = optText(body.notes, 20000);
  return { data };
}
