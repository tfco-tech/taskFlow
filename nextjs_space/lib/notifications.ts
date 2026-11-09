import { prisma } from '@/lib/prisma';
import { publishTaskLive } from '@/lib/live-events';
import { sendSlackNotifications } from '@/lib/slack-notify';

export const NOTIFICATION_TYPES = {
  STATUS: 'STATUS',
  UPDATED: 'UPDATED',
  ASSIGNED: 'ASSIGNED',
  COMMENT: 'COMMENT',
  ATTACHMENT: 'ATTACHMENT',
  MENTION: 'MENTION',
  CREATED: 'CREATED',
  DELETED: 'DELETED',
  DEADLINE: 'DEADLINE',
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

export type TaskNotifySnapshot = {
  id: string;
  number: number;
  title: string;
  creatorId: string;
  assigneeId: string | null;
  departmentId: string | null;
  originDepartmentId: string | null;
  status: string;
  priority: string;
};

/** Map a Prisma task row to the notification snapshot shape. */
export function taskNotifySnapshot(task: {
  id: string;
  number: number;
  title: string;
  creatorId: string;
  assigneeId: string | null;
  departmentId: string | null;
  originDepartmentId: string | null;
  status: string;
  priority: string;
}): TaskNotifySnapshot {
  return {
    id: task.id,
    number: task.number,
    title: task.title,
    creatorId: task.creatorId,
    assigneeId: task.assigneeId,
    departmentId: task.departmentId,
    originDepartmentId: task.originDepartmentId,
    status: task.status,
    priority: task.priority,
  };
}

/** Users directly or indirectly related to a task (creator, assignee, dept heads). */
export async function resolveTaskStakeholderIds(task: TaskNotifySnapshot): Promise<string[]> {
  const ids = new Set<string>();
  if (task.creatorId) ids.add(task.creatorId);
  if (task.assigneeId) ids.add(task.assigneeId);

  const extraAssignees = await prisma.taskAssignee.findMany({
    where: { taskId: task.id },
    select: { userId: true },
  });
  for (const a of extraAssignees) {
    ids.add(a.userId);
  }

  const deptIds = [task.departmentId, task.originDepartmentId].filter(Boolean) as string[];
  if (deptIds.length > 0) {
    const depts = await prisma.department.findMany({
      where: { id: { in: deptIds } },
      select: { headId: true },
    });
    for (const d of depts) {
      if (d.headId) ids.add(d.headId);
    }
  } else if (!task.departmentId) {
    // Unclaimed pool: notify every department head so one can claim the task.
    const heads = await prisma.department.findMany({
      where: { headId: { not: null } },
      select: { headId: true },
    });
    for (const d of heads) {
      if (d.headId) ids.add(d.headId);
    }
  }

  return [...ids];
}

type NotifyInput = {
  task: TaskNotifySnapshot;
  /** Null for events raised by the system rather than by a user. */
  actorId: string | null;
  type: NotificationType;
  payload?: Record<string, unknown>;
  /** Extra recipients (e.g. newly assigned user). */
  extraUserIds?: string[];
  /** If true, skip notifying stakeholders and only notify extraUserIds. */
  onlyExtra?: boolean;
};

/** Create in-app notifications for stakeholders except the actor. */
export async function notifyTaskStakeholders({
  task,
  actorId,
  type,
  payload = {},
  extraUserIds = [],
  onlyExtra = false,
}: NotifyInput): Promise<void> {
  try {
    const stakeholderIds = onlyExtra ? [] : await resolveTaskStakeholderIds(task);
    const recipients = new Set<string>([...stakeholderIds, ...extraUserIds]);
    if (actorId) recipients.delete(actorId);

    if (recipients.size > 0) {
      const payloadData = {
        taskTitle: task.title,
        taskNumber: task.number,
        ...payload,
      };
      const data = [...recipients].map((userId) => ({
        userId,
        actorId,
        taskId: task.id,
        type,
        payload: payloadData,
      }));

      await prisma.notification.createMany({ data });

      // Fire-and-forget Slack DMs (do not block the API response path longer than needed).
      void sendSlackNotifications({
        recipientUserIds: [...recipients],
        type,
        taskTitle: task.title,
        taskNumber: task.number,
        taskId: type === 'DELETED' ? null : task.id,
        actorId,
        payload: payloadData,
        status: task.status,
        priority: task.priority,
        departmentId: task.departmentId,
        originDepartmentId: task.originDepartmentId,
      });
    }

    publishTaskLive({
      taskId: task.id,
      actorId: actorId ?? undefined,
      notifyUserIds: [...recipients],
    });
  } catch (e) {
    console.error('notifyTaskStakeholders failed', e);
    publishTaskLive({ taskId: task.id, actorId: actorId ?? undefined });
  }
}

export function describeTaskFieldChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  const fields: string[] = [];
  if (before.title !== after.title) fields.push('title');
  if (before.description !== after.description) fields.push('description');
  if (before.priority !== after.priority) fields.push('priority');
  const beforeDeadline = before.deadline ? new Date(before.deadline as string).toISOString() : null;
  const afterDeadline = after.deadline ? new Date(after.deadline as string).toISOString() : null;
  if (beforeDeadline !== afterDeadline) fields.push('deadline');
  if (before.departmentId !== after.departmentId) fields.push('department');
  return fields;
}
