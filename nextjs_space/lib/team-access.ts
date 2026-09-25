import { hasAdminAccess, type AdminSessionUser } from '@/lib/admin-access';

export const TEAM_ACCESS_VALUES = ['NONE', 'OWN_DEPARTMENT', 'FULL'] as const;
export type TeamAccessLevel = (typeof TEAM_ACCESS_VALUES)[number];

export const TEAM_DEPT_VISIBILITY_VALUES = ['FULL', 'HEADS_ONLY'] as const;
export type TeamDepartmentVisibilityLevel = (typeof TEAM_DEPT_VISIBILITY_VALUES)[number];

export type TeamDepartmentGrant = {
  departmentId: string;
  visibility: TeamDepartmentVisibilityLevel;
};

export type TeamAccessUser = AdminSessionUser & {
  departmentId?: string | null;
  teamAccess?: string | null;
};

export function parseTeamAccess(value: unknown): TeamAccessLevel | null {
  if (typeof value !== 'string') return null;
  return TEAM_ACCESS_VALUES.includes(value as TeamAccessLevel)
    ? (value as TeamAccessLevel)
    : null;
}

export function parseTeamDepartmentVisibility(value: unknown): TeamDepartmentVisibilityLevel | null {
  if (typeof value !== 'string') return null;
  return TEAM_DEPT_VISIBILITY_VALUES.includes(value as TeamDepartmentVisibilityLevel)
    ? (value as TeamDepartmentVisibilityLevel)
    : null;
}

/** Normalize grants from API body; skips invalid ids / duplicates. */
export function parseTeamDepartmentGrants(value: unknown): TeamDepartmentGrant[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const grants: TeamDepartmentGrant[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const departmentId = String((item as { departmentId?: unknown }).departmentId ?? '').trim();
    const visibility =
      parseTeamDepartmentVisibility((item as { visibility?: unknown }).visibility) ?? 'FULL';
    if (!departmentId || seen.has(departmentId)) continue;
    seen.add(departmentId);
    grants.push({ departmentId, visibility });
  }
  return grants;
}

/** Effective scope for the Team tab / org-chart API. Admins always see the full org. */
export function resolveTeamAccess(user: TeamAccessUser | null | undefined): TeamAccessLevel {
  if (!user) return 'NONE';
  if (hasAdminAccess(user)) return 'FULL';
  return parseTeamAccess(user.teamAccess) ?? 'FULL';
}

export function canAccessTeamTab(user: TeamAccessUser | null | undefined): boolean {
  return resolveTeamAccess(user) !== 'NONE';
}

export type OrgChartUser = {
  id: string;
  name: string;
  email: string;
  slackName: string;
  role: string;
  isSuperAdmin: boolean;
  isActive: boolean;
  departmentId?: string | null;
};

export type OrgChartDepartment = {
  id: string;
  name: string;
  headId: string | null;
  head: {
    id: string;
    name: string;
    email: string;
    slackName: string;
    role: string;
  } | null;
};

export type OrgChartPayload = {
  admins: Omit<OrgChartUser, 'departmentId'>[];
  departments: {
    id: string;
    name: string;
    head: Omit<OrgChartUser, 'departmentId'> | null;
    employees: Omit<OrgChartUser, 'departmentId'>[];
    employeeCount: number;
  }[];
  unassigned: Omit<OrgChartUser, 'departmentId'>[];
};

function mapOrgUser(u: OrgChartUser): Omit<OrgChartUser, 'departmentId'> {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    slackName: u.slackName,
    role: u.role,
    isSuperAdmin: u.isSuperAdmin,
    isActive: u.isActive !== false,
  };
}

function buildDeptVisibilityMap(
  scope: TeamAccessLevel,
  viewerDepartmentId: string | null | undefined,
  grants: TeamDepartmentGrant[],
): Map<string, TeamDepartmentVisibilityLevel> | null {
  if (scope === 'FULL') return null;
  if (scope === 'NONE') return new Map();

  const map = new Map<string, TeamDepartmentVisibilityLevel>();
  if (viewerDepartmentId) {
    map.set(viewerDepartmentId, 'FULL');
  }
  for (const grant of grants) {
    // Own department always stays full structure when included via teamAccess.
    if (grant.departmentId === viewerDepartmentId) continue;
    map.set(grant.departmentId, grant.visibility);
  }
  return map;
}

/** Build org-chart JSON with optional per-department visibility for limited access. */
export function buildOrgChartPayload(
  users: OrgChartUser[],
  departments: OrgChartDepartment[],
  scope: TeamAccessLevel,
  viewerDepartmentId?: string | null,
  grants: TeamDepartmentGrant[] = [],
  options?: { showAdmins?: boolean },
): OrgChartPayload {
  const visibilityByDept = buildDeptVisibilityMap(scope, viewerDepartmentId, grants);
  const mapAdmins = () => users.filter((u) => u.role === 'ADMIN').map(mapOrgUser);

  if (visibilityByDept) {
    const scopedDepartments = departments.filter((d) => visibilityByDept.has(d.id));
    const deptNodes = scopedDepartments.map((dept) => {
      const visibility = visibilityByDept.get(dept.id) ?? 'FULL';
      const headUser = dept.headId ? users.find((u) => u.id === dept.headId) : null;
      const employees =
        visibility === 'HEADS_ONLY'
          ? []
          : users.filter(
              (u) => u.departmentId === dept.id && u.id !== dept.headId && u.role !== 'ADMIN',
            );
      return {
        id: dept.id,
        name: dept.name,
        head: headUser ? mapOrgUser(headUser) : null,
        employees: employees.map(mapOrgUser),
        employeeCount: employees.length,
      };
    });
    return {
      admins: options?.showAdmins ? mapAdmins() : [],
      departments: deptNodes,
      unassigned: [],
    };
  }

  const admins = mapAdmins();

  const deptNodes = departments.map((dept) => {
    const headUser = dept.headId ? users.find((u) => u.id === dept.headId) : null;
    const employees = users.filter(
      (u) => u.departmentId === dept.id && u.id !== dept.headId && u.role !== 'ADMIN',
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
      ...users.filter((u) => u.departmentId === d.id && u.role !== 'ADMIN').map((u) => u.id),
    ]),
  ]);

  const unassigned = users.filter((u) => !assignedIds.has(u.id)).map(mapOrgUser);

  return {
    admins,
    departments: deptNodes,
    unassigned,
  };
}
