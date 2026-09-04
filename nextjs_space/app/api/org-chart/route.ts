export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [users, departments] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        slackName: true,
        role: true,
        departmentId: true,
        isSuperAdmin: true,
      },
      orderBy: { name: 'asc' },
    }),
    prisma.department.findMany({
      select: {
        id: true,
        name: true,
        headId: true,
        head: { select: { id: true, name: true, email: true, slackName: true, role: true } },
      },
      orderBy: { name: 'asc' },
    }),
  ]);

  const admins = users.filter((u) => u.role === 'ADMIN');

  const mapOrgUser = (u: (typeof users)[number]) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    slackName: u.slackName,
    role: u.role,
    isSuperAdmin: u.isSuperAdmin,
  });

  const deptNodes = departments.map((dept) => {
    const headUser = dept.headId ? users.find((u) => u.id === dept.headId) : null;
    const employees = users.filter(
      (u) =>
        u.departmentId === dept.id &&
        u.id !== dept.headId &&
        u.role !== 'ADMIN',
    );
    return {
      id: dept.id,
      name: dept.name,
      head: headUser ? mapOrgUser(headUser) : null,
      employees: employees.map(mapOrgUser),
      employeeCount: employees.length,
    };
  });

  const assignedIds = new Set<string>([
    ...admins.map((u) => u.id),
    ...departments.flatMap((d) => [
      ...(d.headId ? [d.headId] : []),
      ...users
        .filter((u) => u.departmentId === d.id && u.role !== 'ADMIN')
        .map((u) => u.id),
    ]),
  ]);

  const unassigned = users
    .filter((u) => !assignedIds.has(u.id))
    .map(mapOrgUser);

  return NextResponse.json({
    admins: admins.map(mapOrgUser),
    departments: deptNodes,
    unassigned,
  });
}
