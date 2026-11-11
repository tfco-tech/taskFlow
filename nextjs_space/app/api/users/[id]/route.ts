export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { parseOfferRoleInput } from '@/lib/offer-roles';
import { hasAdminAccess } from '@/lib/admin-access';
import { passwordFields } from '@/lib/user-password';
import { deleteUserWithRelations } from '@/lib/user-delete';
import { normalizeLogin } from '@/lib/user-display-name';
import { normalizeSlackName } from '@/lib/slack-name';
import { publishLive } from '@/lib/live-events';
import { parseTeamAccess, parseTeamDepartmentGrants, type TeamDepartmentGrant } from '@/lib/team-access';
import { parseTaskDepartmentIds, syncUserTaskDepartments } from '@/lib/task-department-access';

const adminUserSelect = {
  id: true,
  login: true,
  email: true,
  name: true,
  telegram: true,
  slackId: true,
  slackName: true,
  role: true,
  departmentId: true,
  isActive: true,
  teamAccess: true,
  teamShowAdmins: true,
  canMultiAssign: true,
  offerRole: true,
  passwordPlain: true,
  isSuperAdmin: true,
  isTechLead: true,
  createdAt: true,
  updatedAt: true,
  teamDepartments: {
    select: {
      departmentId: true,
      visibility: true,
      department: { select: { id: true, name: true } },
    },
  },
  taskDepartments: {
    select: {
      departmentId: true,
      department: { select: { id: true, name: true } },
    },
  },
} as const;

async function syncTeamDepartments(userId: string, grants: TeamDepartmentGrant[]) {
  if (grants.length > 0) {
    const ids = grants.map((g) => g.departmentId);
    const count = await prisma.department.count({ where: { id: { in: ids } } });
    if (count !== ids.length) {
      throw new Error('DEPARTMENT_NOT_FOUND');
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.userTeamDepartment.deleteMany({ where: { userId } });
    if (grants.length === 0) return;
    await tx.userTeamDepartment.createMany({
      data: grants.map((g) => ({
        userId,
        departmentId: g.departmentId,
        visibility: g.visibility,
      })),
    });
  });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }
  const { id } = await params;
  const body = await req.json();
  const {
    name,
    login,
    email,
    telegram,
    slackId,
    slackName,
    role,
    departmentId,
    password,
    isSuperAdmin,
    teamAccess,
    teamShowAdmins,
    teamDepartments,
    taskDepartments,
    canMultiAssign,
    offerRole,
    isActive,
    isTechLead,
  } = body;

  const data: Record<string, unknown> = {};
  if (name) data.name = name;
  if (login !== undefined) data.login = normalizeLogin(String(login));
  if (email !== undefined) data.email = String(email).trim().toLowerCase();
  if (telegram !== undefined) data.telegram = String(telegram).trim();
  if (slackId !== undefined) data.slackId = String(slackId).trim();
  if (slackName !== undefined) data.slackName = normalizeSlackName(slackName);
  if (role) data.role = role;
  if (departmentId !== undefined) data.departmentId = departmentId || null;
  if (isSuperAdmin !== undefined) data.isSuperAdmin = !!isSuperAdmin;
  if (canMultiAssign !== undefined) data.canMultiAssign = !!canMultiAssign;
  if (offerRole !== undefined) {
    const parsed = parseOfferRoleInput(offerRole);
    if (parsed === undefined) return NextResponse.json({ error: 'Невірна роль для заявок на офери' }, { status: 400 });
    data.offerRole = parsed;
  }
  if (isActive !== undefined) data.isActive = !!isActive;
  if (isTechLead !== undefined) data.isTechLead = !!isTechLead;
  if (teamAccess !== undefined) {
    const parsed = parseTeamAccess(teamAccess);
    if (!parsed) {
      return NextResponse.json({ error: 'Невірний рівень доступу до команди' }, { status: 400 });
    }
    data.teamAccess = parsed;
  }
  if (password) Object.assign(data, passwordFields(password));

  if (teamDepartments !== undefined && parseTeamDepartmentGrants(teamDepartments) === null) {
    return NextResponse.json({ error: 'Невірний список доступів до відділів' }, { status: 400 });
  }
  if (taskDepartments !== undefined && parseTaskDepartmentIds(taskDepartments) === null) {
    return NextResponse.json({ error: 'Невірний список доступів до задач по відділах' }, { status: 400 });
  }

  try {
    if (data.login) {
      const clash = await prisma.user.findFirst({ where: { login: data.login as string, NOT: { id } } });
      if (clash) return NextResponse.json({ error: 'Користувач з таким логіном вже існує' }, { status: 400 });
    }
    if (data.email) {
      const clash = await prisma.user.findFirst({ where: { email: data.email as string, NOT: { id } } });
      if (clash) return NextResponse.json({ error: 'Користувач з таким email вже існує' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      select: { teamAccess: true },
    });
    const effectiveAccess =
      (data.teamAccess as string | undefined) ?? existing?.teamAccess ?? 'FULL';
    if (effectiveAccess !== 'OWN_DEPARTMENT') {
      data.teamShowAdmins = false;
    } else if (teamShowAdmins !== undefined) {
      data.teamShowAdmins = Boolean(teamShowAdmins);
    }

    const user = await prisma.user.update({
      where: { id },
      data,
      select: { id: true, departmentId: true, teamAccess: true },
    });

    if (isTechLead === true) {
      await prisma.user.updateMany({
        where: { isTechLead: true, NOT: { id } },
        data: { isTechLead: false },
      });
    }

    if (teamDepartments !== undefined || teamAccess !== undefined || departmentId !== undefined) {
      const effectiveAccess = (data.teamAccess as string | undefined) ?? user.teamAccess;
      const ownDeptId =
        departmentId !== undefined ? departmentId || null : user.departmentId;

      if (effectiveAccess !== 'OWN_DEPARTMENT') {
        await syncTeamDepartments(id, []);
      } else if (teamDepartments !== undefined) {
        const grants = (parseTeamDepartmentGrants(teamDepartments) ?? []).filter(
          (g) => g.departmentId !== ownDeptId,
        );
        try {
          await syncTeamDepartments(id, grants);
        } catch (err: any) {
          if (err?.message === 'DEPARTMENT_NOT_FOUND') {
            return NextResponse.json({ error: 'Один або кілька відділів не знайдено' }, { status: 400 });
          }
          throw err;
        }
      } else if (ownDeptId) {
        await prisma.userTeamDepartment.deleteMany({
          where: { userId: id, departmentId: ownDeptId },
        });
      }
    }

    if (taskDepartments !== undefined) {
      try {
        await syncUserTaskDepartments(id, parseTaskDepartmentIds(taskDepartments) ?? []);
      } catch (err: any) {
        if (err?.message === 'DEPARTMENT_NOT_FOUND') {
          return NextResponse.json({ error: 'Один або кілька відділів не знайдено' }, { status: 400 });
        }
        throw err;
      }
    }

    const updated = await prisma.user.findUnique({
      where: { id },
      select: adminUserSelect,
    });
    publishLive({ topic: 'users', actorId: (session.user as any).id });
    publishLive({ topic: 'org', actorId: (session.user as any).id });
    publishLive({ topic: 'departments', actorId: (session.user as any).id });
    return NextResponse.json(updated);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Помилка оновлення' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  const { id } = await params;
  const myId = (session.user as any).id;

  if (id === myId) {
    return NextResponse.json({ error: 'Не можна видалити власний обліковий запис' }, { status: 400 });
  }

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Користувача не знайдено' }, { status: 404 });
  }

  try {
    await deleteUserWithRelations(id);
    publishLive({ topic: 'users', actorId: myId });
    publishLive({ topic: 'org', actorId: myId });
    publishLive({ topic: 'departments', actorId: myId });
    publishLive({ topic: 'tasks', actorId: myId });
    publishLive({ topic: 'stats', actorId: myId });
    return NextResponse.json({ success: true });
  } catch (e: any) {
    const code = e?.code;
    if (code === 'P2003') {
      return NextResponse.json(
        { error: 'Не вдалося видалити: користувач повʼязаний з іншими записами в системі' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: e?.message ?? 'Помилка видалення' }, { status: 500 });
  }
}
