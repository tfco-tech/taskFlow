export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';

import { normalizeLogin, nameFromLogin } from '@/lib/user-display-name';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password, name, login } = body;

    if (!email || !password || !name) {
      return NextResponse.json({ error: 'Всі поля обовʼязкові' }, { status: 400 });
    }

    const normalizedLogin = normalizeLogin(login || email.split('@')[0] || email);
    const normalizedEmail = String(email).trim().toLowerCase();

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

    const hashed = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        login: normalizedLogin,
        email: normalizedEmail,
        password: hashed,
        name: name.trim() || nameFromLogin(normalizedLogin),
        role: 'EMPLOYEE',
      },
    });

    return NextResponse.json({ id: user.id, login: user.login, email: user.email, name: user.name });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message ?? 'Помилка сервера' }, { status: 500 });
  }
}
