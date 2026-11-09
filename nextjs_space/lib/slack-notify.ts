import { prisma } from '@/lib/prisma';
import { isSlackConfigured, sendSlackDm, type SlackBlock } from '@/lib/slack';
import type { NotificationType } from '@/lib/notifications';
import { formatDeadlineDate } from '@/lib/date-format';
import { formatTaskNumber, formatTaskRef } from '@/lib/task-ref';

const STATUS_EN: Record<string, string> = {
  TODO: 'To do',
  NEW: 'New',
  IN_PROGRESS: 'In progress',
  REVIEW: 'In review',
  DONE: 'Done',
  REJECTED: 'Rejected',
  PROBLEM: 'Problem',
};

const PRIORITY_EN: Record<string, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
};

const FIELD_EN: Record<string, string> = {
  title: 'title',
  description: 'description',
  priority: 'priority',
  deadline: 'deadline',
  department: 'department',
};

const TYPE_EN: Record<NotificationType, string> = {
  STATUS: '🔄 Status change',
  UPDATED: '✏️ Task updated',
  ASSIGNED: '👤 Assignment',
  COMMENT: '💬 New comment',
  ATTACHMENT: '📎 Attachment',
  MENTION: '📣 Mention',
  CREATED: '✨ New task',
  DELETED: '🗑️ Task deleted',
  DEADLINE: '⏰ Deadline approaching',
};

function appBaseUrl(): string {
  return (process.env.NEXTAUTH_URL || process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
}

function botDisplayName(): string {
  return process.env.SLACK_BOT_NAME?.trim() || 'silence | TaskFlow';
}

function taskUrl(taskId: string | null | undefined): string | null {
  if (!taskId) return null;
  return `${appBaseUrl()}/tasks/${taskId}`;
}

function formatStatus(code: string | null | undefined): string {
  if (!code) return '—';
  return STATUS_EN[code] ?? code;
}

function formatPriority(code: string | null | undefined): string {
  if (!code) return '—';
  return PRIORITY_EN[code] ?? code;
}

function formatDepartment(executing: string | null | undefined, origin: string | null | undefined): string {
  if (executing && origin && executing !== origin) return `${origin} → ${executing}`;
  return executing || origin || '—';
}

function headerBlocks(eventTitle: string): SlackBlock[] {
  return [
    {
      type: 'header',
      text: { type: 'plain_text', text: `${botDisplayName()} · ${eventTitle}`, emoji: true },
    },
  ];
}

function fieldsRow(pairs: Array<[string, string]>): SlackBlock {
  return {
    type: 'section',
    fields: pairs.map(([label, value]) => ({
      type: 'mrkdwn',
      text: `*${label}*\n${value}`,
    })),
  };
}

function linkBlock(url: string): SlackBlock {
  return {
    type: 'actions',
    elements: [
      {
        type: 'button',
        text: { type: 'plain_text', text: 'Open task', emoji: true },
        url,
        action_id: 'open_task',
      },
    ],
  };
}

export function buildSlackNotification(opts: {
  type: NotificationType;
  taskTitle: string;
  taskNumber?: number | null;
  taskId?: string | null;
  actorName: string;
  payload: Record<string, unknown>;
  status?: string | null;
  priority?: string | null;
  departmentName?: string | null;
  originDepartmentName?: string | null;
}): { text: string; blocks: SlackBlock[] } {
  const eventTitle = TYPE_EN[opts.type] ?? opts.type;
  const number =
    opts.taskNumber ??
    (opts.payload.taskNumber != null ? Number(opts.payload.taskNumber) : null);
  const title = formatTaskRef(number, opts.taskTitle || 'Untitled');
  const actor = opts.actorName || 'Someone';
  const url = taskUrl(opts.taskId);
  const blocks: SlackBlock[] = [...headerBlocks(eventTitle)];

  // Prefer payload status on STATUS events (already the new value).
  const statusCode =
    opts.type === 'STATUS' && opts.payload.status
      ? String(opts.payload.status)
      : opts.status;
  const priorityCode = opts.priority;

  const detailPairs: Array<[string, string]> = [
    ['🆔 ID', formatTaskNumber(number) || '—'],
    ['📌 Task', opts.taskTitle || 'Untitled'],
    ['👤 By', actor],
    ['🏢 Department', formatDepartment(opts.departmentName, opts.originDepartmentName)],
    ['📊 Status', formatStatus(statusCode)],
    ['⚡ Priority', formatPriority(priorityCode)],
  ];

  switch (opts.type) {
    case 'STATUS': {
      const status = String(opts.payload.status ?? '');
      const prev = String(opts.payload.previousStatus ?? '');
      detailPairs.push([
        '🔁 Change',
        prev
          ? `${formatStatus(prev)} → *${formatStatus(status)}*`
          : formatStatus(status),
      ]);
      break;
    }
    case 'UPDATED': {
      const fields = Array.isArray(opts.payload.fields) ? (opts.payload.fields as string[]) : [];
      detailPairs.push([
        '📝 Changed',
        fields.map((f) => FIELD_EN[f] ?? f).join(', ') || '—',
      ]);
      break;
    }
    case 'ASSIGNED':
      detailPairs.push(['➡️ Action', 'Assignee was updated']);
      break;
    case 'COMMENT': {
      const preview = String(opts.payload.preview ?? '').trim();
      if (preview) {
        detailPairs.push([
          '💬 Comment',
          preview.length > 200 ? `${preview.slice(0, 200)}…` : preview,
        ]);
      }
      break;
    }
    case 'ATTACHMENT': {
      const action = opts.payload.action === 'removed' ? 'File removed' : 'File added';
      const file = String(opts.payload.fileName ?? '');
      detailPairs.push(['➡️ Action', action]);
      if (file) detailPairs.push(['📎 File', file]);
      break;
    }
    case 'MENTION': {
      const preview = String(opts.payload.preview ?? '').trim();
      detailPairs.push(['📣 Mention', 'You were mentioned']);
      if (preview) {
        detailPairs.push([
          '💬 Text',
          preview.length > 200 ? `${preview.slice(0, 200)}…` : preview,
        ]);
      }
      break;
    }
    case 'CREATED':
      detailPairs.push(['➡️ Action', 'A task you are involved in was created']);
      break;
    case 'DELETED':
      detailPairs.push(['➡️ Action', 'Task was deleted']);
      break;
    case 'DEADLINE':
      detailPairs.push(['⏰ Deadline', formatDeadlineDate(String(opts.payload.deadline ?? '')) || '—']);
      break;
    default:
      break;
  }

  // Slack section fields are shown in pairs of 2; keep readable chunks.
  for (let i = 0; i < detailPairs.length; i += 2) {
    const chunk = detailPairs.slice(i, i + 2);
    blocks.push(fieldsRow(chunk));
  }

  if (url && opts.type !== 'DELETED') {
    blocks.push({ type: 'divider' });
    blocks.push(linkBlock(url));
  }

  const text = `[${botDisplayName()}] ${eventTitle}: ${title} (by ${actor}) · ${formatPriority(priorityCode)} · ${formatDepartment(opts.departmentName, opts.originDepartmentName)}`;
  return { text, blocks };
}

/** Fan-out Slack DMs for recipients who have slackId set. Non-blocking errors. */
export async function sendSlackNotifications(opts: {
  recipientUserIds: string[];
  type: NotificationType;
  taskTitle: string;
  taskNumber?: number | null;
  taskId?: string | null;
  actorId: string | null;
  payload: Record<string, unknown>;
  status?: string | null;
  priority?: string | null;
  departmentId?: string | null;
  originDepartmentId?: string | null;
}): Promise<void> {
  if (!isSlackConfigured() || opts.recipientUserIds.length === 0) return;

  try {
    const deptIds = [opts.departmentId, opts.originDepartmentId].filter(Boolean) as string[];

    const [recipients, actor, departments] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: opts.recipientUserIds } },
        select: { id: true, slackId: true, name: true },
      }),
      opts.actorId
        ? prisma.user.findUnique({
            where: { id: opts.actorId },
            select: { name: true, login: true },
          })
        : Promise.resolve(null),
      deptIds.length > 0
        ? prisma.department.findMany({
            where: { id: { in: deptIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([] as Array<{ id: string; name: string }>),
    ]);

    const deptNameById = new Map(departments.map((d) => [d.id, d.name]));
    const actorName = actor?.name || actor?.login || (opts.actorId ? 'Someone' : 'TaskFlow');
    const { text, blocks } = buildSlackNotification({
      type: opts.type,
      taskTitle: opts.taskTitle,
      taskNumber: opts.taskNumber,
      taskId: opts.taskId,
      actorName,
      payload: opts.payload,
      status: opts.status,
      priority: opts.priority,
      departmentName: opts.departmentId ? deptNameById.get(opts.departmentId) ?? null : null,
      originDepartmentName: opts.originDepartmentId
        ? deptNameById.get(opts.originDepartmentId) ?? null
        : null,
    });

    const targets = recipients.filter((u) => u.slackId?.trim());
    await Promise.allSettled(
      targets.map((u) =>
        sendSlackDm({
          slackUserId: u.slackId.trim(),
          text,
          blocks,
        }),
      ),
    );
  } catch (e) {
    console.error('sendSlackNotifications failed', e);
  }
}
