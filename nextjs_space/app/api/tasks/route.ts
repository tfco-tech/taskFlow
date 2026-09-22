export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { buildEmployeeTaskListFilter, buildHeadTaskListFilter, getTaskAccess, taskAccessUserFromSession } from '@/lib/task-access';
import { hasAdminAccess } from '@/lib/admin-access';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';
import { resolveMentionUserIds } from '@/lib/mentions-server';

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const status = url.searchParams.get('status');
  const priority = url.searchParams.get('priority');
  const departmentId = url.searchParams.get('departmentId');
  const assigneeId = url.searchParams.get('assigneeId');
  const parentId = url.searchParams.get('parentId');
  const topLevel = url.searchParams.get('topLevel');

  const where: any = {};
  if (status) where.status = status;
  if (priority) where.priority = priority;
  if (departmentId) where.departmentId = departmentId;
  if (assigneeId) where.assigneeId = assigneeId;
  if (parentId) where.parentId = parentId;
  if (topLevel === 'true') where.parentId = null;

  const role = (session.user as any).role;
  const myId = (session.user as any).id;
  const myDept = (session.user as any).departmentId;
  const isAdminUser = hasAdminAccess(session.user as any);
  const scope = url.searchParams.get('scope');

  // Personal scopes — available for every role inside /tasks.
  if (scope === 'assigned') {
    where.assigneeId = myId;
    // Include subtasks assigned to the user (do not force top-level only).
    delete where.parentId;
  } else if (scope === 'created') {
    where.creatorId = myId;
    // Include subtasks created by the user (do not force top-level only).
    delete where.parentId;
  } else if (isAdminUser) {
    // Super admin with a department can optionally narrow the list (like HEAD).
    const isSuperAdmin = !!(session.user as any).isSuperAdmin;
    if (isSuperAdmin && role !== 'ADMIN' && myDept && scope) {
      const headScope = scope === 'dept' ? null : scope;
      Object.assign(where, buildHeadTaskListFilter(myDept, myId, headScope));
    }
  } else if (role === 'EMPLOYEE') {
    Object.assign(where, buildEmployeeTaskListFilter(myId, scope));
  } else if (role === 'HEAD' && myDept) {
    Object.assign(where, buildHeadTaskListFilter(myDept, myId, scope));
  }

  const tasks = await prisma.task.findMany({
    where,
    include: {
      assignee: { select: { id: true, name: true, email: true } },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
      _count: { select: { subtasks: true, comments: true, attachments: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json(tasks);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const role = (session.user as any).role;
  const myId = (session.user as any).id;
  const myDept = (session.user as any).departmentId;
  const isAdminUser = hasAdminAccess(session.user as any);
  const accessUser = taskAccessUserFromSession(session.user as any);

  const body = await req.json();
  const {
    title,
    description,
    priority,
    deadline,
    departmentId: bodyDepartmentId,
    assigneeId: bodyAssigneeId,
    parentId,
    unassignedDepartment,
  } = body;

  if (!isAdminUser && role === 'EMPLOYEE') {
    if (!myDept) {
      return NextResponse.json({ error: 'Щоб поставити задачу, потрібно бути привʼязаним до відділу' }, { status: 400 });
    }
  }

  if (!title) {
    return NextResponse.json({ error: 'Назва обовʼязкова' }, { status: 400 });
  }

  const wantsAllHeads = !!unassignedDepartment || bodyDepartmentId === '__ALL_HEADS__';

  let departmentId = bodyDepartmentId === '__ALL_HEADS__' ? null : bodyDepartmentId;
  let assigneeId = bodyAssigneeId;
  let originDepartmentId: string | null = null;

  if (parentId) {
    const parentTask = await prisma.task.findUnique({ where: { id: parentId } });
    if (!parentTask) {
      return NextResponse.json({ error: 'Батьківську задачу не знайдено' }, { status: 404 });
    }
    const parentAccess = getTaskAccess(accessUser, parentTask);
    const canAddSubtask =
      isAdminUser ||
      parentAccess.canManage ||
      parentAccess.isCreator ||
      (role === 'HEAD' && parentAccess.canView);
    if (!canAddSubtask) {
      return NextResponse.json({ error: 'Немає прав додавати підзадачі' }, { status: 403 });
    }
    // Subtask inherits routing and assignee from the parent task.
    departmentId = parentTask.departmentId;
    originDepartmentId = parentTask.originDepartmentId;
    assigneeId = parentTask.assigneeId;
  } else if (wantsAllHeads) {
    // Unknown department: visible to all department heads until one claims it.
    departmentId = null;
    assigneeId = null;
    originDepartmentId = !isAdminUser ? (myDept || null) : null;
    if (!isAdminUser && !myDept && (role === 'EMPLOYEE' || role === 'HEAD')) {
      return NextResponse.json({ error: 'Щоб поставити задачу, потрібно бути привʼязаним до відділу' }, { status: 400 });
    }
  } else if (!isAdminUser && role === 'EMPLOYEE') {
    // Employee picks target department; task routes to that department's head.
    departmentId = bodyDepartmentId || myDept;
    assigneeId = null;
    originDepartmentId = myDept;

    if (!departmentId) {
      return NextResponse.json({ error: 'Оберіть відділ-виконавець або «Усім керівникам»' }, { status: 400 });
    }

    const targetDept = await prisma.department.findUnique({ where: { id: departmentId } });
    if (!targetDept) {
      return NextResponse.json({ error: 'Відділ не знайдено' }, { status: 400 });
    }
  } else {
    // ADMIN / super admin / HEAD — admin-level users act above department routing.
    originDepartmentId = !isAdminUser && role === 'HEAD' ? (myDept || null) : null;
  }

  // Cross-department: initiator sends work to another department's head for assignment.
  const isCrossDepartment =
    !parentId &&
    !wantsAllHeads &&
    !isAdminUser &&
    (role === 'HEAD' || role === 'EMPLOYEE') &&
    !!departmentId &&
    !!myDept &&
    departmentId !== myDept;

  if (isCrossDepartment) {
    // Hierarchy rule: cannot pre-assign an executor in another department.
    if (assigneeId) {
      return NextResponse.json(
        { error: 'Задачу іншому відділу не можна одразу призначити виконавцю. Її призначить керівник того відділу.' },
        { status: 400 },
      );
    }
  }

  // Top-level employee requests never pre-assign; subtasks keep parent assignee.
  if (!parentId && !isAdminUser && role === 'EMPLOYEE') {
    assigneeId = null;
  }
  if (wantsAllHeads) {
    assigneeId = null;
  }

  const task = await prisma.task.create({
    data: {
      title,
      description: description || null,
      priority: priority || 'MEDIUM',
      deadline: deadline ? new Date(deadline) : null,
      departmentId: departmentId || null,
      originDepartmentId,
      assigneeId:
        parentId
          ? (assigneeId || null)
          : wantsAllHeads || isCrossDepartment || (!isAdminUser && role === 'EMPLOYEE')
            ? null
            : (assigneeId || null),
      creatorId: myId,
      parentId: parentId || null,
    },
    include: {
      assignee: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
    },
  });

  await notifyTaskStakeholders({
    task: taskNotifySnapshot(task),
    actorId: myId,
    type: NOTIFICATION_TYPES.CREATED,
    extraUserIds: task.assigneeId ? [task.assigneeId] : [],
  });

  if (description) {
    const mentionedIds = await resolveMentionUserIds(String(description), myId);
    if (mentionedIds.length > 0) {
      await notifyTaskStakeholders({
        task: taskNotifySnapshot(task),
        actorId: myId,
        type: NOTIFICATION_TYPES.MENTION,
        payload: { preview: String(description).slice(0, 120), source: 'description' },
        extraUserIds: mentionedIds,
        onlyExtra: true,
      });
    }
  }

  return NextResponse.json(task);
}
