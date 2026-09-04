export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';
import { passwordFields } from '@/lib/user-password';
import { deleteUserWithRelations } from '@/lib/user-delete';
import { normalizeLogin } from '@/lib/user-display-name';
import { normalizeSlackName } from '@/lib/slack-name';
import { publishLive } from '@/lib/live-events';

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
  passwordPlain: true,
  isSuperAdmin: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !hasAdminAccess(session.user as any)) {
    return NextResponse.json({ error: 'Доступ заборонено' }, { status: 403 });
  }
  const { id } = await params;
  const { name, login, email, telegram, slackId, slackName, role, departmentId, password, isSuperAdmin } = await req.json();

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
  if (password) Object.assign(data, passwordFields(password));

  try {
    if (data.login) {
      const clash = await prisma.user.findFirst({ where: { login: data.login as string, NOT: { id } } });
      if (clash) return NextResponse.json({ error: 'Користувач з таким логіном вже існує' }, { status: 400 });
    }
    if (data.email) {
      const clash = await prisma.user.findFirst({ where: { email: data.email as string, NOT: { id } } });
      if (clash) return NextResponse.json({ error: 'Користувач з таким email вже існує' }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id },
      data,
      select: adminUserSelect,
    });
    publishLive({ topic: 'users', actorId: (session.user as any).id });
    publishLive({ topic: 'org', actorId: (session.user as any).id });
    publishLive({ topic: 'departments', actorId: (session.user as any).id });
    return NextResponse.json(user);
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
