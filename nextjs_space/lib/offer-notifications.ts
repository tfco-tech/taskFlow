import { prisma } from '@/lib/prisma';
import { publishLive } from '@/lib/live-events';
import { isSlackConfigured, sendSlackDm, type SlackBlock } from '@/lib/slack';
import { listAffiliateManagerIds } from '@/lib/offer-access';
import { formatOfferNumber, formatOfferRef, offerDisplayTitle } from '@/lib/offer-stages';

export const OFFER_NOTIFICATION_TYPES = {
  OFFER_CREATED: 'OFFER_CREATED',
  OFFER_STAGE: 'OFFER_STAGE',
  OFFER_UPDATED: 'OFFER_UPDATED',
  OFFER_COMMENT: 'OFFER_COMMENT',
  OFFER_MENTION: 'OFFER_MENTION',
  OFFER_STALE: 'OFFER_STALE',
} as const;

export type OfferNotificationType = (typeof OFFER_NOTIFICATION_TYPES)[keyof typeof OFFER_NOTIFICATION_TYPES];

export type OfferNotifySnapshot = {
  id: string;
  number: number;
  offerName: string;
  buyerId: string;
  managerId: string | null;
  stage: string;
  geo: string[];
};

export function offerNotifySnapshot(r: OfferNotifySnapshot & { notes?: string | null }): OfferNotifySnapshot {
  return {
    id: r.id,
    number: r.number,
    // Title is optional: fall back to the first line of the description.
    offerName: offerDisplayTitle(r),
    buyerId: r.buyerId,
    managerId: r.managerId,
    stage: r.stage,
    geo: r.geo,
  };
}

/** Buyer + assigned manager; all Affiliate Managers when nobody has picked the request up yet. */
export async function resolveOfferStakeholderIds(r: OfferNotifySnapshot): Promise<string[]> {
  const ids = new Set<string>([r.buyerId]);
  if (r.managerId) ids.add(r.managerId);
  else for (const id of await listAffiliateManagerIds()) ids.add(id);
  return [...ids];
}

/** Refresh /offers lists and the open request page for everyone allowed to see it. */
export function publishOfferLive(opts: { offerId: string; actorId?: string; notifyUserIds?: string[] }): void {
  publishLive({ topic: 'offers', actorId: opts.actorId, taskId: opts.offerId });
  publishLive({ topic: 'offer', actorId: opts.actorId, taskId: opts.offerId });
  if (opts.notifyUserIds && opts.notifyUserIds.length > 0) {
    publishLive({ topic: 'notification', userIds: opts.notifyUserIds, actorId: opts.actorId });
  }
}

/** In-app notification + Slack DM to stakeholders (minus the actor). Never throws. */
export async function notifyOfferStakeholders(opts: {
  request: OfferNotifySnapshot;
  actorId: string | null;
  type: OfferNotificationType;
  payload?: Record<string, unknown>;
  extraUserIds?: string[];
  onlyExtra?: boolean;
}): Promise<void> {
  const { request, actorId, type, payload = {}, extraUserIds = [], onlyExtra = false } = opts;
  let recipients: string[] = [];
  try {
    const base = onlyExtra ? [] : await resolveOfferStakeholderIds(request);
    const set = new Set([...base, ...extraUserIds]);
    if (actorId) set.delete(actorId);
    recipients = [...set];
    if (recipients.length > 0) {
      const payloadData = { offerName: request.offerName, offerNumber: request.number, ...payload };
      await prisma.notification.createMany({
        data: recipients.map((userId) => ({
          userId,
          actorId,
          offerRequestId: request.id,
          type,
          payload: payloadData,
        })),
      });
      void sendOfferSlackNotifications({ recipientUserIds: recipients, type, request, actorId, payload: payloadData });
    }
  } catch (e) {
    console.error('notifyOfferStakeholders failed', e);
  }
  publishOfferLive({ offerId: request.id, actorId: actorId ?? undefined, notifyUserIds: recipients });
}

const STAGE_EN: Record<string, string> = {
  NEW: 'New',
  IN_PROGRESS: 'In progress',
  DONE: 'Done',
  REJECTED: 'Rejected',
};

const TYPE_EN: Record<OfferNotificationType, string> = {
  OFFER_CREATED: '🆕 New offer request',
  OFFER_STAGE: '🔄 Offer request stage',
  OFFER_UPDATED: '✏️ Offer request updated',
  OFFER_COMMENT: '💬 Offer request comment',
  OFFER_MENTION: '📣 Mention in offer request',
  OFFER_STALE: '⏳ Offer request is stuck',
};

function appBaseUrl(): string {
  return (process.env.NEXTAUTH_URL || process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
}

function botDisplayName(): string {
  return process.env.SLACK_BOT_NAME?.trim() || 'silence | TaskFlow';
}

function clip(s: string, n = 200): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

export function buildOfferSlackNotification(opts: {
  type: OfferNotificationType;
  request: OfferNotifySnapshot;
  actorName: string;
  payload: Record<string, unknown>;
}): { text: string; blocks: SlackBlock[] } {
  const { type, request, actorName, payload } = opts;
  const eventTitle = TYPE_EN[type] ?? type;
  const stage = String(payload.stage ?? request.stage);
  const pairs: Array<[string, string]> = [
    ['🆔 ID', formatOfferNumber(request.number) || '—'],
    ['📌 Title', request.offerName || '—'],
    ['🌍 GEO', request.geo.length ? request.geo.join(', ') : '—'],
    ['👤 By', actorName],
    ['📊 Stage', STAGE_EN[stage] ?? stage],
  ];
  if (type === 'OFFER_STAGE') {
    const prev = String(payload.previousStage ?? '');
    if (prev) pairs.push(['🔁 Change', `${STAGE_EN[prev] ?? prev} → *${STAGE_EN[stage] ?? stage}*`]);
  }
  if (type === 'OFFER_STALE' && payload.days != null) {
    pairs.push(['⏳ On this stage', `${payload.days} days`]);
  }
  const note = String(payload.preview ?? payload.rejectReason ?? '').trim();
  if (note) pairs.push(['💬 Text', clip(note)]);

  const blocks: SlackBlock[] = [
    { type: 'header', text: { type: 'plain_text', text: `${botDisplayName()} · ${eventTitle}`, emoji: true } },
  ];
  for (let i = 0; i < pairs.length; i += 2) {
    blocks.push({
      type: 'section',
      fields: pairs.slice(i, i + 2).map(([label, value]) => ({ type: 'mrkdwn', text: `*${label}*\n${value}` })),
    });
  }
  blocks.push({ type: 'divider' });
  blocks.push({
    type: 'actions',
    elements: [
      {
        type: 'button',
        text: { type: 'plain_text', text: 'Open request', emoji: true },
        url: `${appBaseUrl()}/offers/${request.id}`,
        action_id: 'open_offer_request',
      },
    ],
  });
  const text = `[${botDisplayName()}] ${eventTitle}: ${formatOfferRef(request.number, request.offerName)} (by ${actorName}) · ${STAGE_EN[stage] ?? stage}`;
  return { text, blocks };
}

async function sendOfferSlackNotifications(opts: {
  recipientUserIds: string[];
  type: OfferNotificationType;
  request: OfferNotifySnapshot;
  actorId: string | null;
  payload: Record<string, unknown>;
}): Promise<void> {
  if (!isSlackConfigured() || opts.recipientUserIds.length === 0) return;
  try {
    const [recipients, actor] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: opts.recipientUserIds } }, select: { slackId: true } }),
      opts.actorId
        ? prisma.user.findUnique({ where: { id: opts.actorId }, select: { name: true, login: true } })
        : Promise.resolve(null),
    ]);
    const actorName = actor?.name || actor?.login || (opts.actorId ? 'Someone' : 'TaskFlow');
    const { text, blocks } = buildOfferSlackNotification({
      type: opts.type,
      request: opts.request,
      actorName,
      payload: opts.payload,
    });
    await Promise.allSettled(
      recipients
        .filter((u) => u.slackId?.trim())
        .map((u) => sendSlackDm({ slackUserId: u.slackId.trim(), text, blocks })),
    );
  } catch (e) {
    console.error('sendOfferSlackNotifications failed', e);
  }
}
