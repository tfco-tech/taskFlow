import { prisma } from '@/lib/prisma';
import { listAffiliateManagerIds } from '@/lib/offer-access';
import { OFFER_CLOSED_STAGES } from '@/lib/offer-stages';
import { OFFER_NOTIFICATION_TYPES, notifyOfferStakeholders, offerNotifySnapshot } from '@/lib/offer-notifications';

/** A request sitting on one open stage longer than this gets one reminder per stage. */
export const OFFER_STALE_DAYS = Number(process.env.OFFER_STALE_DAYS) > 0 ? Number(process.env.OFFER_STALE_DAYS) : 3;
const DAY_MS = 24 * 60 * 60_000;
const CHECK_INTERVAL_MS = 30 * 60_000;
const FIRST_CHECK_DELAY_MS = 2 * 60_000;

export async function sendStaleOfferReminders(now: Date = new Date()): Promise<number> {
  const threshold = new Date(now.getTime() - OFFER_STALE_DAYS * DAY_MS);
  const candidates = await prisma.offerRequest.findMany({
    where: {
      stage: { notIn: [...OFFER_CLOSED_STAGES] },
      stageChangedAt: { lte: threshold },
      staleReminderSentAt: null,
    },
  });

  let sent = 0;
  for (const r of candidates) {
    // Claim first so overlapping checks never announce the same stage twice.
    const claimed = await prisma.offerRequest.updateMany({
      where: { id: r.id, staleReminderSentAt: null, stageChangedAt: r.stageChangedAt },
      data: { staleReminderSentAt: now },
    });
    if (claimed.count === 0) continue;

    const days = Math.floor((now.getTime() - r.stageChangedAt.getTime()) / DAY_MS);
    // Open stages wait on the manager; with nobody assigned, every Affiliate Manager is reminded.
    const waitingOn = r.managerId ? [r.managerId] : await listAffiliateManagerIds();
    await notifyOfferStakeholders({
      request: offerNotifySnapshot(r),
      actorId: null,
      type: OFFER_NOTIFICATION_TYPES.OFFER_STALE,
      payload: { days, stage: r.stage },
      extraUserIds: waitingOn,
      onlyExtra: true,
    });
    sent += 1;
  }
  return sent;
}

const globalKey = '__taskflow_offer_reminders__';

export function startOfferReminders(): void {
  const g = globalThis as typeof globalThis & { [globalKey]?: boolean };
  if (g[globalKey]) return;
  g[globalKey] = true;
  const check = () => {
    sendStaleOfferReminders().catch((e) => console.error('Offer reminders failed', e));
  };
  setTimeout(check, FIRST_CHECK_DELAY_MS);
  setInterval(check, CHECK_INTERVAL_MS);
}
