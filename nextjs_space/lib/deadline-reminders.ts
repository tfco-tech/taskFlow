import {
  deadlineDueAt,
  isDeadlineDateOnly,
  zonedTimeToUtc,
} from '@/lib/date-format';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';

const CHECK_INTERVAL_MS = 5 * 60_000;
const FIRST_CHECK_DELAY_MS = 60_000;
const TIMED_DEADLINE_LEAD_MS = 2 * 60 * 60_000;
const DATE_ONLY_REMINDER_HOUR = 9;
const LOOKBACK_MS = 24 * 60 * 60_000;

/** A date-only deadline has no time to count back from, so remind on that morning instead. */
export function reminderDueAt(deadline: Date): Date {
  if (!isDeadlineDateOnly(deadline)) return new Date(deadline.getTime() - TIMED_DEADLINE_LEAD_MS);
  return zonedTimeToUtc(
    deadline.getUTCFullYear(),
    deadline.getUTCMonth(),
    deadline.getUTCDate(),
    DATE_ONLY_REMINDER_HOUR,
    0,
  );
}

/** Reminds assignees (or the creator of an unassigned task) once per deadline. */
export async function sendDueDeadlineReminders(now: Date = new Date()): Promise<number> {
  const candidates = await prisma.task.findMany({
    where: {
      deadline: {
        gte: new Date(now.getTime() - LOOKBACK_MS),
        lte: new Date(now.getTime() + TIMED_DEADLINE_LEAD_MS),
      },
      deadlineReminderSentAt: null,
      status: { notIn: ['DONE', 'REJECTED'] },
    },
    include: { assignees: { select: { userId: true } } },
  });

  let sent = 0;
  for (const task of candidates) {
    const deadline = task.deadline as Date;
    // Past-due tasks are skipped so a restart or first deploy cannot send a burst of stale reminders.
    if (now < reminderDueAt(deadline) || now >= deadlineDueAt(deadline)) continue;

    // Claim first: a task must not be announced twice even if two checks overlap.
    const claimed = await prisma.task.updateMany({
      where: { id: task.id, deadlineReminderSentAt: null, deadline },
      data: { deadlineReminderSentAt: now },
    });
    if (claimed.count === 0) continue;

    const assigneeIds = new Set(task.assignees.map((a) => a.userId));
    if (task.assigneeId) assigneeIds.add(task.assigneeId);

    await notifyTaskStakeholders({
      task: taskNotifySnapshot(task),
      actorId: null,
      type: NOTIFICATION_TYPES.DEADLINE,
      payload: { deadline: deadline.toISOString() },
      extraUserIds: assigneeIds.size > 0 ? [...assigneeIds] : [task.creatorId],
      onlyExtra: true,
    });
    sent += 1;
  }
  return sent;
}

const globalKey = '__taskflow_deadline_reminders__';

export function startDeadlineReminders(): void {
  const g = globalThis as typeof globalThis & { [globalKey]?: boolean };
  if (g[globalKey]) return;
  g[globalKey] = true;

  const check = () => {
    sendDueDeadlineReminders().catch((e) => console.error('Deadline reminders failed', e));
  };
  setTimeout(check, FIRST_CHECK_DELAY_MS);
  setInterval(check, CHECK_INTERVAL_MS);
}
