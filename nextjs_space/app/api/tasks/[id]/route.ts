export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/file-storage';
import { getTaskAccess, resolveTaskAccessUser } from '@/lib/task-access';
import { hasAdminAccess } from '@/lib/admin-access';
import {
  NOTIFICATION_TYPES,
  describeTaskFieldChanges,
  notifyTaskStakeholders,
  taskNotifySnapshot,
} from '@/lib/notifications';
import { resolveMentionUserIds } from '@/lib/mentions-server';
import {
  assigneeUserSelect,
  normalizeAssigneeIds,
  userCanMultiAssign,
} from '@/lib/task-assignees';
import { getTaskAssigneeIds, replaceTaskAssignees } from '@/lib/task-assignees-db';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      assignee: { select: assigneeUserSelect },
      assignees: { include: { user: { select: assigneeUserSelect } } },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
      parent: { select: { id: true, title: true, number: true } },
      subtasks: {
        include: {
          assignee: { select: { id: true, name: true } },
          assignees: { include: { user: { select: { id: true, name: true } } } },
          _count: { select: { subtasks: true, comments: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
      comments: {
        include: {
          author: { select: { id: true, name: true, login: true } },
          attachments: { orderBy: { createdAt: 'asc' } },
        },
        orderBy: { createdAt: 'asc' },
      },
      attachments: {
        where: { commentId: null },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!task) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

  const assigneeIds = task.assignees.map((a) => a.userId);
  const access = getTaskAccess(await resolveTaskAccessUser(session.user as any), {
    ...task,
    assigneeIds,
  });
  if (!access.canView) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const comments = await Promise.all(
    task.comments.map(async (c) => ({
      ...c,
      attachments: await Promise.all(
        c.attachments.map(async (a) => ({
          ...a,
          url: await getFileUrl(a.cloudStoragePath, a.contentType, a.isPublic),
        })),
      ),
    })),
  );

  return NextResponse.json({ ...task, comments });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const body = await req.json();

  const role = (session.user as any).role;
  const myId = (session.user as any).id;
  const myDept = (session.user as any).departmentId;

  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

  const existingAssigneeIds = await getTaskAssigneeIds(id);
  const accessUser = await resolveTaskAccessUser(session.user as any);
  const access = getTaskAccess(accessUser, { ...existing, assigneeIds: existingAssigneeIds });

  const wantsClaim =
    !!body.claimDepartment &&
    !existing.departmentId &&
    !existing.assigneeId &&
    role === 'HEAD' &&
    !!myDept;

  const { canManage, isAssignee, isCreator, canEdit, canChangeStatus, canClaim, canAssign } = access;

  if (!access.canView && !wantsClaim) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  if (!canManage && !isAssignee && !isCreator && !wantsClaim) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  // Claim unassigned pool task into the current head's department (atomic).
  if (wantsClaim) {
    if (!canClaim) {
      return NextResponse.json({ error: 'Немає прав забрати цю задачу' }, { status: 403 });
    }
    const claimed = await prisma.task.updateMany({
      where: { id, departmentId: null, assigneeId: null },
      data: { departmentId: myDept },
    });
    if (claimed.count === 0) {
      return NextResponse.json(
        { error: 'Задачу вже забрав інший керівник відділу' },
        { status: 409 },
      );
    }
    const task = await prisma.task.findUnique({
      where: { id },
      include: {
        assignee: { select: assigneeUserSelect },
        assignees: { include: { user: { select: assigneeUserSelect } } },
        creator: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
        originDepartment: { select: { id: true, name: true } },
      },
    });
    if (!task) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

    await notifyTaskStakeholders({
      task: taskNotifySnapshot(task),
      actorId: myId,
      type: NOTIFICATION_TYPES.UPDATED,
      payload: { fields: ['department'], claimed: true },
    });

    return NextResponse.json(task);
  }

  const isAdmin = hasAdminAccess(session.user as any);
  const canMulti = userCanMultiAssign(session.user as any);
  const data: any = {};
  let nextAssigneeIds: string[] | null = null;

  if (body.assigneeIds !== undefined || body.assigneeId !== undefined) {
    if (!canAssign) {
      return NextResponse.json(
        { error: 'Немає прав призначати виконавців' },
        { status: 403 },
      );
    }
    nextAssigneeIds = normalizeAssigneeIds(body.assigneeIds, body.assigneeId);
    if (!canMulti && nextAssigneeIds.length > 1) {
      nextAssigneeIds = nextAssigneeIds.slice(0, 1);
    }
    if (nextAssigneeIds.length > 0) {
      const assignees = await prisma.user.findMany({
        where: { id: { in: nextAssigneeIds } },
        select: { id: true, departmentId: true },
      });
      if (assignees.length !== nextAssigneeIds.length) {
        return NextResponse.json({ error: 'Одного або кількох виконавців не знайдено' }, { status: 400 });
      }
      if (existing.departmentId && !isAdmin) {
        const invalid = assignees.some((a) => a.departmentId !== existing.departmentId);
        if (invalid) {
          return NextResponse.json(
            { error: 'Виконавець має належати до відділу-виконавця' },
            { status: 400 },
          );
        }
      }
    }
  }

  // Full edits (title/description/priority/deadline/department) — managers or task creator.
  if (canManage) {
    if (body.title !== undefined) data.title = body.title;
    if (body.description !== undefined) data.description = body.description;
    if (body.priority !== undefined) data.priority = body.priority;
    if (body.deadline !== undefined) data.deadline = body.deadline ? new Date(body.deadline) : null;
    if (body.departmentId !== undefined) data.departmentId = body.departmentId || null;
  } else if (isCreator && canEdit) {
    if (body.title !== undefined) data.title = body.title;
    if (body.description !== undefined) data.description = body.description;
    if (body.priority !== undefined) data.priority = body.priority;
    if (body.deadline !== undefined) data.deadline = body.deadline ? new Date(body.deadline) : null;
  }

  if (body.status !== undefined && canChangeStatus) {
    data.status = body.status;
  }

  // The edit form resends an unchanged deadline, so compare before re-arming the reminder.
  if (data.deadline !== undefined && data.deadline?.getTime() !== existing.deadline?.getTime()) {
    data.deadlineReminderSentAt = null;
  }

  if (Object.keys(data).length === 0 && nextAssigneeIds === null) {
    return NextResponse.json({ error: 'Немає змін' }, { status: 400 });
  }

  if (Object.keys(data).length > 0) {
    await prisma.task.update({ where: { id }, data });
  }

  if (nextAssigneeIds !== null) {
    const prevSet = new Set(existingAssigneeIds);
    const nextSet = new Set(nextAssigneeIds);
    const changed =
      prevSet.size !== nextSet.size || [...nextSet].some((uid) => !prevSet.has(uid));
    if (changed) {
      await replaceTaskAssignees(id, nextAssigneeIds, { syncSubtasks: !existing.parentId });
      const newlyAdded = nextAssigneeIds.filter((uid) => !prevSet.has(uid));
      const snapshotTask = await prisma.task.findUnique({ where: { id } });
      if (snapshotTask) {
        await notifyTaskStakeholders({
          task: taskNotifySnapshot(snapshotTask),
          actorId: myId,
          type: NOTIFICATION_TYPES.ASSIGNED,
          payload: { assigneeIds: nextAssigneeIds },
          extraUserIds: newlyAdded.length > 0 ? newlyAdded : nextAssigneeIds,
        });
      }
    }
  }

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      assignee: { select: assigneeUserSelect },
      assignees: { include: { user: { select: assigneeUserSelect } } },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
    },
  });
  if (!task) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

  const snapshot = taskNotifySnapshot(task);

  if (data.status !== undefined && data.status !== existing.status) {
    await notifyTaskStakeholders({
      task: snapshot,
      actorId: myId,
      type: NOTIFICATION_TYPES.STATUS,
      payload: { status: data.status, previousStatus: existing.status },
    });
  }

  const fieldChanges = describeTaskFieldChanges(
    {
      title: existing.title,
      description: existing.description,
      priority: existing.priority,
      deadline: existing.deadline,
      departmentId: existing.departmentId,
    },
    {
      title: task.title,
      description: task.description,
      priority: task.priority,
      deadline: task.deadline,
      departmentId: task.departmentId,
    },
  );
  if (fieldChanges.length > 0) {
    await notifyTaskStakeholders({
      task: snapshot,
      actorId: myId,
      type: NOTIFICATION_TYPES.UPDATED,
      payload: { fields: fieldChanges },
    });
  }

  if (
    data.description !== undefined &&
    data.description !== existing.description &&
    typeof data.description === 'string'
  ) {
    const mentionedIds = await resolveMentionUserIds(data.description, myId);
    if (mentionedIds.length > 0) {
      await notifyTaskStakeholders({
        task: snapshot,
        actorId: myId,
        type: NOTIFICATION_TYPES.MENTION,
        payload: { preview: data.description.slice(0, 120), source: 'description' },
        extraUserIds: mentionedIds,
        onlyExtra: true,
      });
    }
  }

  return NextResponse.json(task);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Задачу не знайдено' }, { status: 404 });

  const access = getTaskAccess(await resolveTaskAccessUser(session.user as any), existing);

  if (!access.canDelete) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const actorId = (session.user as any).id as string;
  await notifyTaskStakeholders({
    task: taskNotifySnapshot(existing),
    actorId,
    type: NOTIFICATION_TYPES.DELETED,
  });

  await prisma.task.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
