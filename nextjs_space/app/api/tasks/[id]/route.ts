export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/file-storage';
import { getTaskAccess, taskAccessUserFromSession } from '@/lib/task-access';
import { hasAdminAccess } from '@/lib/admin-access';
import {
  NOTIFICATION_TYPES,
  describeTaskFieldChanges,
  notifyTaskStakeholders,
  taskNotifySnapshot,
} from '@/lib/notifications';
import { resolveMentionUserIds } from '@/lib/mentions-server';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      assignee: { select: { id: true, name: true, email: true } },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
      parent: { select: { id: true, title: true, number: true } },
      subtasks: {
        include: {
          assignee: { select: { id: true, name: true } },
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

  const access = getTaskAccess(taskAccessUserFromSession(session.user as any), task);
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

  const accessUser = taskAccessUserFromSession(session.user as any);
  const access = getTaskAccess(accessUser, existing);

  const wantsClaim =
    !!body.claimDepartment &&
    !existing.departmentId &&
    !existing.assigneeId &&
    role === 'HEAD' &&
    !!myDept;

  const { canManage, isAssignee, isCreator, canEdit, canChangeStatus, canClaim } = access;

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
        assignee: { select: { id: true, name: true } },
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

  const isExecutingHead = role === 'HEAD' && existing.departmentId === myDept;

  const data: any = {};

  // Assignee (executor) assignment: only ADMIN or the head of the EXECUTING department.
  // Enforces the hierarchy — a task routed to another department is assigned by that department's head.
  const isAdmin = hasAdminAccess(session.user as any);

  if (body.assigneeId !== undefined) {
    if (!(isAdmin || isExecutingHead)) {
      return NextResponse.json({ error: 'Лише керівник відділу-виконавця може призначати виконавця' }, { status: 403 });
    }
    if (body.assigneeId) {
      const assignee = await prisma.user.findUnique({ where: { id: body.assigneeId } });
      if (!assignee || (existing.departmentId && assignee.departmentId !== existing.departmentId && !isAdmin)) {
        return NextResponse.json({ error: 'Виконавець має належати до відділу-виконавця' }, { status: 400 });
      }
    }
    data.assigneeId = body.assigneeId || null;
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

  // Status can be changed by managers, assignee, or creator.
  if (body.status !== undefined && canChangeStatus) {
    data.status = body.status;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: 'Немає змін' }, { status: 400 });
  }

  const task = await prisma.task.update({
    where: { id },
    data,
    include: {
      assignee: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
    },
  });

  const snapshot = taskNotifySnapshot(task);

  if (data.status !== undefined && data.status !== existing.status) {
    await notifyTaskStakeholders({
      task: snapshot,
      actorId: myId,
      type: NOTIFICATION_TYPES.STATUS,
      payload: { status: data.status, previousStatus: existing.status },
    });
  }

  if (data.assigneeId !== undefined && data.assigneeId !== existing.assigneeId) {
    // Keep subtasks on the same executor as the parent task.
    if (!existing.parentId) {
      await prisma.task.updateMany({
        where: { parentId: id },
        data: { assigneeId: data.assigneeId || null },
      });
    }
    await notifyTaskStakeholders({
      task: snapshot,
      actorId: myId,
      type: NOTIFICATION_TYPES.ASSIGNED,
      payload: { assigneeId: data.assigneeId },
      extraUserIds: data.assigneeId ? [data.assigneeId] : [],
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

  const access = getTaskAccess(taskAccessUserFromSession(session.user as any), existing);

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
