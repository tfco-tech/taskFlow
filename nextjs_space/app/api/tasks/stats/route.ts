export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { hasAdminAccess } from '@/lib/admin-access';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const role = (session.user as any).role;
  const myId = (session.user as any).id;
  const where: any = {};
  if (hasAdminAccess(session.user as any)) {
    // all tasks
  } else if (role === 'EMPLOYEE') {
    where.OR = [
      { assigneeId: myId },
      { assignees: { some: { userId: myId } } },
      { creatorId: myId },
    ];
  } else if (role === 'HEAD') {
    const myDept = (session.user as any).departmentId;
    where.OR = [
      { departmentId: myDept },
      { departmentId: null, assigneeId: null },
    ];
  }

  const statuses = ['TODO', 'NEW', 'IN_PROGRESS', 'REVIEW', 'DONE', 'REJECTED', 'PROBLEM'] as const;
  const counts: Record<string, number> = {};
  for (const s of statuses) {
    counts[s] = await prisma.task.count({ where: { ...where, status: s } });
  }

  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  // Departments overview is admin / super admin only.
  const isAdmin = hasAdminAccess(session.user as any);
  const departments = isAdmin
    ? await prisma.department.findMany({
        include: {
          _count: { select: { tasks: true, employees: true } },
        },
      })
    : [];

  return NextResponse.json({ counts, total, departments });
}
