export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import {
  buildOrgChartPayload,
  canAccessTeamTab,
  resolveTeamAccess,
  type OrgChartUser,
  type TeamDepartmentGrant,
  type TeamDepartmentVisibilityLevel,
} from '@/lib/team-access';
import { hasAdminAccess } from '@/lib/admin-access';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const viewer = session.user as {
    id: string;
    role?: string;
    isSuperAdmin?: boolean;
    departmentId?: string | null;
    teamAccess?: string | null;
  };

  if (!hasAdminAccess(viewer) && !canAccessTeamTab(viewer)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const scope = resolveTeamAccess(viewer);

  const [users, departments, viewerPrefs] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        slackName: true,
        role: true,
        departmentId: true,
        isSuperAdmin: true,
        isActive: true,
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
    scope === 'OWN_DEPARTMENT' && viewer.id
      ? prisma.user.findUnique({
          where: { id: viewer.id },
          select: {
            teamShowAdmins: true,
            teamDepartments: { select: { departmentId: true, visibility: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  const grants: TeamDepartmentGrant[] = (viewerPrefs?.teamDepartments ?? []).map((row) => ({
    departmentId: row.departmentId,
    visibility: row.visibility as TeamDepartmentVisibilityLevel,
  }));

  const payload = buildOrgChartPayload(
    users as OrgChartUser[],
    departments,
    scope,
    viewer.departmentId,
    grants,
    { showAdmins: !!viewerPrefs?.teamShowAdmins },
  );

  return NextResponse.json(payload);
}
