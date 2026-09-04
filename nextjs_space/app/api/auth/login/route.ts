export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';

import { normalizeLogin, nameFromLogin } from '@/lib/user-display-name';

export async function POST(req: NextRequest) {
  try {
    const { login, password } = await req.json();
    if (!login || !password) {
      return NextResponse.json({ error: 'Логін та пароль обовʼязкові' }, { status: 400 });
    }
    const user = await prisma.user.findUnique({ where: { login: normalizeLogin(login) } });
    if (!user) {
      return NextResponse.json({ error: 'Невірні облікові дані' }, { status: 401 });
    }
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return NextResponse.json({ error: 'Невірні облікові дані' }, { status: 401 });
    }
    return NextResponse.json({ id: user.id, login: user.login, email: user.email, name: user.name, role: user.role });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message ?? 'Помилка сервера' }, { status: 500 });
  }
}
