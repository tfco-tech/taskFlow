import { prisma } from '@/lib/prisma';

/** Normalize department id list from API body; skips invalid / duplicates. */
export function parseTaskDepartmentIds(value: unknown): string[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of value) {
    let departmentId = '';
    if (typeof item === 'string') {
      departmentId = item.trim();
    } else if (item && typeof item === 'object') {
      departmentId = String((item as { departmentId?: unknown }).departmentId ?? '').trim();
    }
    if (!departmentId || seen.has(departmentId)) continue;
    seen.add(departmentId);
    ids.push(departmentId);
  }
  return ids;
}

export async function loadUserTaskViewDepartmentIds(userId: string): Promise<string[]> {
  const rows = await prisma.userTaskDepartment.findMany({
    where: { userId },
    select: { departmentId: true },
  });
  return rows.map((r) => r.departmentId);
}

export async function syncUserTaskDepartments(userId: string, departmentIds: string[]) {
  if (departmentIds.length > 0) {
    const count = await prisma.department.count({ where: { id: { in: departmentIds } } });
    if (count !== departmentIds.length) {
      throw new Error('DEPARTMENT_NOT_FOUND');
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.userTaskDepartment.deleteMany({ where: { userId } });
    if (departmentIds.length === 0) return;
    await tx.userTaskDepartment.createMany({
      data: departmentIds.map((departmentId) => ({ userId, departmentId })),
    });
  });
}

/** Tasks in granted departments as executing or origin (view-only grant). */
export function buildGrantedDeptTaskListFilter(departmentIds: string[]) {
  if (departmentIds.length === 0) return null;
  return {
    OR: [
      { departmentId: { in: departmentIds } },
      { originDepartmentId: { in: departmentIds } },
    ],
  };
}

/** Merge Prisma where fragments into a single OR (unwraps nested OR when possible). */
export function mergeTaskOrFilters(
  ...parts: Array<Record<string, unknown> | null | undefined>
): Record<string, unknown> {
  const clauses: Record<string, unknown>[] = [];
  for (const part of parts) {
    if (!part || Object.keys(part).length === 0) continue;
    const keys = Object.keys(part);
    if (keys.length === 1 && Array.isArray(part.OR)) {
      for (const clause of part.OR as Record<string, unknown>[]) {
        clauses.push(clause);
      }
    } else {
      clauses.push(part);
    }
  }
  if (clauses.length === 0) return {};
  if (clauses.length === 1) return clauses[0];
  return { OR: clauses };
}
