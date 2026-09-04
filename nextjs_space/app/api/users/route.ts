export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';
import { passwordFields } from '@/lib/user-password';
import { nameFromLogin, normalizeLogin } from '@/lib/user-display-name';
import { normalizeSlackName } from '@/lib/slack-name';
import { publishLive } from '@/lib/live-events';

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
  department: { select: { id: true, name: true } },
  createdAt: true,
} as const;

const adminUserSelect = {
  ...publicUserSelect,
  passwordPlain: true,
  isSuperAdmin: true,
  updatedAt: true,
} as const;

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
    if (msg.includes('Unknown field')) {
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
  const { login, email, password, telegram, slackId, slackName, role, departmentId, isSuperAdmin } = await req.json();
  const normalizedLogin = normalizeLogin(login ?? '');
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  const normalizedSlackName = normalizeSlackName(slackName);

  if (!normalizedLogin || !normalizedEmail || !password || !telegram?.trim() || !slackId?.trim() || !normalizedSlackName) {
    return NextResponse.json({ error: 'Логін, email, пароль, Telegram, Slack ID та Slack name обовʼязкові' }, { status: 400 });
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
      ...passwordFields(password),
    },
    select: adminUserSelect,
  });
  publishLive({ topic: 'users', actorId: (session.user as any).id });
  publishLive({ topic: 'org', actorId: (session.user as any).id });
  publishLive({ topic: 'departments', actorId: (session.user as any).id });
  return NextResponse.json(user);
  } catch (e: any) {
    console.error('POST /api/users', e);
    const msg = String(e?.message ?? '');
    if (msg.includes('Unknown argument') || msg.includes('Unknown field')) {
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
