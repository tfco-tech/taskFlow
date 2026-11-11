export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { parseOfferRoleInput } from '@/lib/offer-roles';
import { hasAdminAccess } from '@/lib/admin-access';
import { passwordFields } from '@/lib/user-password';
import { nameFromLogin, normalizeLogin } from '@/lib/user-display-name';
import { normalizeSlackName } from '@/lib/slack-name';
import { publishLive } from '@/lib/live-events';
import { parseTeamAccess, parseTeamDepartmentGrants, type TeamDepartmentGrant } from '@/lib/team-access';
import { parseTaskDepartmentIds, syncUserTaskDepartments } from '@/lib/task-department-access';

const teamDepartmentsSelect = {
  select: {
    departmentId: true,
    visibility: true,
    department: { select: { id: true, name: true } },
  },
} as const;

const taskDepartmentsSelect = {
  select: {
    departmentId: true,
    department: { select: { id: true, name: true } },
  },
} as const;

const publicUserSelect = {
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
  isTechLead: true,
  teamAccess: true,
  teamShowAdmins: true,
  canMultiAssign: true,
  offerRole: true,
  department: { select: { id: true, name: true } },
  createdAt: true,
} as const;

const adminUserSelect = {
  ...publicUserSelect,
  passwordPlain: true,
  isSuperAdmin: true,
  updatedAt: true,
  teamDepartments: teamDepartmentsSelect,
  taskDepartments: taskDepartmentsSelect,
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

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const isAdmin = hasAdminAccess(session.user as any);
  try {
    const users = await prisma.user.findMany({
      select: isAdmin ? adminUserSelect : publicUserSelect,
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(users);
  } catch (e: any) {
    console.error('GET /api/users', e);
    const msg = String(e?.message ?? '');
    if (msg.includes('Unknown field') || msg.includes('UserTeamDepartment') || msg.includes('UserTaskDepartment')) {
      return NextResponse.json(
        { error: 'База не синхронізована. Зупиніть dev-сервер і виконайте: npm run db:migrate' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: msg || 'Помилка завантаження' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const {
      login,
      email,
      password,
      telegram,
      slackId,
      slackName,
      role,
      departmentId,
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
    const normalizedLogin = normalizeLogin(login ?? '');
    const normalizedEmail = String(email ?? '').trim().toLowerCase();
    const normalizedSlackName = normalizeSlackName(slackName);
    const normalizedTeamAccess = parseTeamAccess(teamAccess) ?? 'FULL';
    const normalizedShowAdmins =
      normalizedTeamAccess === 'OWN_DEPARTMENT' ? Boolean(teamShowAdmins) : false;
    const grants =
      normalizedTeamAccess === 'OWN_DEPARTMENT'
        ? (parseTeamDepartmentGrants(teamDepartments) ?? []).filter(
            (g) => g.departmentId !== (departmentId || null),
          )
        : [];
    const taskDeptIds = parseTaskDepartmentIds(taskDepartments) ?? [];

    if (
      !normalizedLogin ||
      !normalizedEmail ||
      !password ||
      !telegram?.trim() ||
      !slackId?.trim() ||
      !normalizedSlackName
    ) {
      return NextResponse.json(
        { error: 'Логін, email, пароль, Telegram, Slack ID та Slack name обовʼязкові' },
        { status: 400 },
      );
    }
    if (teamDepartments !== undefined && parseTeamDepartmentGrants(teamDepartments) === null) {
      return NextResponse.json({ error: 'Невірний список доступів до відділів' }, { status: 400 });
    }
    if (taskDepartments !== undefined && parseTaskDepartmentIds(taskDepartments) === null) {
      return NextResponse.json({ error: 'Невірний список доступів до задач по відділах' }, { status: 400 });
    }

    const [existingLogin, existingEmail] = await Promise.all([
      prisma.user.findUnique({ where: { login: normalizedLogin } }),
      prisma.user.findUnique({ where: { email: normalizedEmail } }),
    ]);
    if (existingLogin) {
      return NextResponse.json({ error: 'Користувач з таким логіном вже існує' }, { status: 400 });
    }
    if (existingEmail) {
      return NextResponse.json({ error: 'Користувач з таким email вже існує' }, { status: 400 });
    }

    const user = await prisma.user.create({
      data: {
        login: normalizedLogin,
        email: normalizedEmail,
        name: nameFromLogin(normalizedLogin),
        telegram: telegram.trim(),
        slackId: slackId.trim(),
        slackName: normalizedSlackName,
        role: role || 'EMPLOYEE',
        departmentId: departmentId || null,
        isSuperAdmin: !!isSuperAdmin,
        canMultiAssign: !!canMultiAssign,
        offerRole: parseOfferRoleInput(offerRole) ?? null,
        isActive: isActive === undefined ? true : !!isActive,
        isTechLead: !!isTechLead,
        teamAccess: normalizedTeamAccess,
        teamShowAdmins: normalizedShowAdmins,
        ...passwordFields(password),
      },
      select: { id: true },
    });

    if (isTechLead) {
      await prisma.user.updateMany({
        where: { isTechLead: true, NOT: { id: user.id } },
        data: { isTechLead: false },
      });
    }

    try {
      await syncTeamDepartments(user.id, grants);
      await syncUserTaskDepartments(user.id, taskDeptIds);
    } catch (err: any) {
      if (err?.message === 'DEPARTMENT_NOT_FOUND') {
        await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
        return NextResponse.json({ error: 'Один або кілька відділів не знайдено' }, { status: 400 });
      }
      throw err;
    }

    const created = await prisma.user.findUnique({
      where: { id: user.id },
      select: adminUserSelect,
    });
    publishLive({ topic: 'users', actorId: (session.user as any).id });
    publishLive({ topic: 'org', actorId: (session.user as any).id });
    publishLive({ topic: 'departments', actorId: (session.user as any).id });
    return NextResponse.json(created);
  } catch (e: any) {
    console.error('POST /api/users', e);
    const msg = String(e?.message ?? '');
    if (msg.includes('Unknown argument') || msg.includes('Unknown field') || msg.includes('UserTeamDepartment') || msg.includes('UserTaskDepartment')) {
      return NextResponse.json(
        { error: 'База не синхронізована. Зупиніть dev-сервер і виконайте: npm run db:migrate' },
        { status: 503 },
      );
    }
    if (e?.code === 'P2002') {
      return NextResponse.json({ error: 'Користувач з таким логіном або email вже існує' }, { status: 400 });
    }
    return NextResponse.json({ error: msg || 'Помилка створення користувача' }, { status: 500 });
  }
}
