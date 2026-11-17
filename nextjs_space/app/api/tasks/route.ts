export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import {
  buildRoleTaskListFilter,
  getTaskAccess,
  resolveTaskAccessUser,
} from '@/lib/task-access';
import { hasAdminAccess } from '@/lib/admin-access';
import { NOTIFICATION_TYPES, notifyTaskStakeholders, taskNotifySnapshot } from '@/lib/notifications';
import { resolveMentionUserIds } from '@/lib/mentions-server';
import {
  assigneeUserSelect,
  assignedToUserFilter,
  normalizeAssigneeIds,
  userCanMultiAssign,
} from '@/lib/task-assignees';
import { getTaskAssigneeIds, replaceTaskAssignees } from '@/lib/task-assignees-db';
import { loadUserTaskViewDepartmentIds } from '@/lib/task-department-access';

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
  if (parentId) where.parentId = parentId;
  if (topLevel === 'true') where.parentId = null;

  const role = (session.user as any).role;
  const myId = (session.user as any).id;
  const myDept = (session.user as any).departmentId;
  const isAdminUser = hasAdminAccess(session.user as any);
  const scope = url.searchParams.get('scope');

  if (scope === 'assigned') {
    Object.assign(where, assignedToUserFilter(myId));
    delete where.parentId;
  } else if (scope === 'created') {
    where.creatorId = myId;
    delete where.parentId;
  } else if (isAdminUser) {
    const isSuperAdmin = !!(session.user as any).isSuperAdmin;
    if (isSuperAdmin && role !== 'ADMIN' && myDept && scope) {
      const headScope = scope === 'dept' ? null : scope;
      Object.assign(where, buildRoleTaskListFilter({
        role: 'HEAD',
        userId: myId,
        departmentId: myDept,
        scope: headScope,
        grantedDepartmentIds: await loadUserTaskViewDepartmentIds(myId),
      }));
    }
  } else {
    Object.assign(
      where,
      buildRoleTaskListFilter({
        role,
        userId: myId,
        departmentId: myDept ?? null,
        scope,
        grantedDepartmentIds: await loadUserTaskViewDepartmentIds(myId),
      }),
    );
  }

  if (assigneeId) {
    const assigneeClause = assignedToUserFilter(assigneeId);
    where.AND = [...(where.AND ?? []), assigneeClause];
  }

  // Executing department filter. ANDed so it only narrows the role's visible set
  // (role filters may themselves constrain departmentId, e.g. HEAD "outgoing").
  if (departmentId) {
    where.AND = [...(where.AND ?? []), { departmentId }];
  }

  const tasks = await prisma.task.findMany({
    where,
    include: {
      assignee: { select: assigneeUserSelect },
      assignees: { include: { user: { select: assigneeUserSelect } } },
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
  const accessUser = await resolveTaskAccessUser(session.user as any);
  const canMulti = userCanMultiAssign(session.user as any);

  const body = await req.json();
  const {
    title,
    description,
    priority,
    deadline,
    departmentId: bodyDepartmentId,
    assigneeId: bodyAssigneeId,
    assigneeIds: bodyAssigneeIds,
    parentId,
    unassignedDepartment,
  } = body;

  if (!isAdminUser && role === 'EMPLOYEE') {
    if (!myDept) {
      return NextResponse.json(
        { error: 'Щоб поставити задачу, потрібно бути привʼязаним до відділу' },
        { status: 400 },
      );
    }
  }

  if (!title) {
    return NextResponse.json({ error: 'Назва обовʼязкова' }, { status: 400 });
  }

  const wantsAllHeads = !!unassignedDepartment || bodyDepartmentId === '__ALL_HEADS__';

  let departmentId = bodyDepartmentId === '__ALL_HEADS__' ? null : bodyDepartmentId;
  let assigneeIds = normalizeAssigneeIds(bodyAssigneeIds, bodyAssigneeId);
  if (!canMulti && assigneeIds.length > 1) {
    assigneeIds = assigneeIds.slice(0, 1);
  }
  let originDepartmentId: string | null = null;

  if (parentId) {
    const parentTask = await prisma.task.findUnique({ where: { id: parentId } });
    if (!parentTask) {
      return NextResponse.json({ error: 'Батьківську задачу не знайдено' }, { status: 404 });
    }
    const parentAccess = getTaskAccess(accessUser, {
      ...parentTask,
      assigneeIds: await getTaskAssigneeIds(parentId),
    });
    const canAddSubtask =
      isAdminUser ||
      parentAccess.canManage ||
      parentAccess.isCreator ||
      (role === 'HEAD' && parentAccess.canView);
    if (!canAddSubtask) {
      return NextResponse.json({ error: 'Немає прав додавати підзадачі' }, { status: 403 });
    }
    departmentId = parentTask.departmentId;
    originDepartmentId = parentTask.originDepartmentId;
    assigneeIds = await getTaskAssigneeIds(parentId);
  } else if (wantsAllHeads) {
    departmentId = null;
    assigneeIds = [];
    originDepartmentId = !isAdminUser ? (myDept || null) : null;
    if (!isAdminUser && !myDept && (role === 'EMPLOYEE' || role === 'HEAD')) {
      return NextResponse.json(
        { error: 'Щоб поставити задачу, потрібно бути привʼязаним до відділу' },
        { status: 400 },
      );
    }
  } else if (!isAdminUser && role === 'EMPLOYEE') {
    departmentId = bodyDepartmentId || myDept;
    if (!canMulti) {
      assigneeIds = [];
    }
    originDepartmentId = myDept;

    if (!departmentId) {
      return NextResponse.json(
        { error: 'Оберіть відділ-виконавець або «Усім керівникам»' },
        { status: 400 },
      );
    }

    const targetDept = await prisma.department.findUnique({ where: { id: departmentId } });
    if (!targetDept) {
      return NextResponse.json({ error: 'Відділ не знайдено' }, { status: 400 });
    }
  } else {
    originDepartmentId = !isAdminUser && role === 'HEAD' ? (myDept || null) : null;
  }

  const isCrossDepartment =
    !parentId &&
    !wantsAllHeads &&
    !isAdminUser &&
    (role === 'HEAD' || role === 'EMPLOYEE') &&
    !!departmentId &&
    !!myDept &&
    departmentId !== myDept;

  if (isCrossDepartment && assigneeIds.length > 0) {
    return NextResponse.json(
      {
        error:
          'Задачу іншому відділу не можна одразу призначити виконавцю. Її призначить керівник того відділу.',
      },
      { status: 400 },
    );
  }

  if (wantsAllHeads) {
    assigneeIds = [];
  }

  if (assigneeIds.length > 0 && departmentId) {
    const assignees = await prisma.user.findMany({
      where: { id: { in: assigneeIds } },
      select: { id: true, departmentId: true },
    });
    if (assignees.length !== assigneeIds.length) {
      return NextResponse.json({ error: 'Одного або кількох виконавців не знайдено' }, { status: 400 });
    }
    if (!isAdminUser) {
      const invalid = assignees.some((a) => a.departmentId !== departmentId);
      if (invalid) {
        return NextResponse.json(
          { error: 'Виконавець має належати до відділу-виконавця' },
          { status: 400 },
        );
      }
    }
  }

  const primaryAssigneeId = assigneeIds[0] ?? null;

  const task = await prisma.task.create({
    data: {
      title,
      description: description || null,
      priority: priority || 'MEDIUM',
      deadline: deadline ? new Date(deadline) : null,
      departmentId: departmentId || null,
      originDepartmentId,
      assigneeId: primaryAssigneeId,
      creatorId: myId,
      parentId: parentId || null,
    },
    include: {
      assignee: { select: assigneeUserSelect },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
    },
  });

  if (assigneeIds.length > 0) {
    await replaceTaskAssignees(task.id, assigneeIds, { syncSubtasks: false });
  }

  const withAssignees = await prisma.task.findUnique({
    where: { id: task.id },
    include: {
      assignee: { select: assigneeUserSelect },
      assignees: { include: { user: { select: assigneeUserSelect } } },
      creator: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      originDepartment: { select: { id: true, name: true } },
    },
  });

  await notifyTaskStakeholders({
    task: taskNotifySnapshot(task),
    actorId: myId,
    type: NOTIFICATION_TYPES.CREATED,
    extraUserIds: assigneeIds,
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

  return NextResponse.json(withAssignees ?? task);
}
