import { hasAdminAccess } from '@/lib/admin-access';
import { assignedToUserFilter } from '@/lib/task-assignees';
import {
  buildGrantedDeptTaskListFilter,
  loadUserTaskViewDepartmentIds,
  mergeTaskOrFilters,
} from '@/lib/task-department-access';

export type TaskAccessUser = {
  id: string;
  role: string;
  departmentId: string | null;
  isSuperAdmin?: boolean;
  canMultiAssign?: boolean;
  /** Extra departments whose tasks this user may view (project manager grants). */
  taskViewDepartmentIds?: string[];
};

export function taskAccessUserFromSession(
  sessionUser: {
    id: string;
    role: string;
    departmentId?: string | null;
    isSuperAdmin?: boolean;
    canMultiAssign?: boolean;
  },
  taskViewDepartmentIds: string[] = [],
): TaskAccessUser {
  return {
    id: sessionUser.id,
    role: sessionUser.role,
    departmentId: sessionUser.departmentId ?? null,
    isSuperAdmin: !!sessionUser.isSuperAdmin,
    canMultiAssign: !!sessionUser.canMultiAssign,
    taskViewDepartmentIds,
  };
}

/** Loads department task-view grants from DB (not stored in JWT). */
export async function resolveTaskAccessUser(sessionUser: {
  id: string;
  role: string;
  departmentId?: string | null;
  isSuperAdmin?: boolean;
  canMultiAssign?: boolean;
}): Promise<TaskAccessUser> {
  const taskViewDepartmentIds = await loadUserTaskViewDepartmentIds(sessionUser.id);
  return taskAccessUserFromSession(sessionUser, taskViewDepartmentIds);
}

export type TaskAccessRecord = {
  creatorId: string;
  assigneeId: string | null;
  departmentId: string | null;
  originDepartmentId: string | null;
  /** Extra executors from TaskAssignee (optional; if omitted, only assigneeId is checked). */
  assigneeIds?: string[];
};

/** Task with no executing department yet — visible to all department heads until claimed. */
export function isUnclaimedDepartmentPool(task: Pick<TaskAccessRecord, 'departmentId' | 'assigneeId'>) {
  return !task.departmentId && !task.assigneeId;
}

function isTaskAssignee(userId: string, task: TaskAccessRecord): boolean {
  if (task.assigneeId === userId) return true;
  if (task.assigneeIds?.includes(userId)) return true;
  return false;
}

function hasGrantedDepartmentView(user: TaskAccessUser, task: TaskAccessRecord): boolean {
  const ids = user.taskViewDepartmentIds;
  if (!ids?.length) return false;
  if (task.departmentId && ids.includes(task.departmentId)) return true;
  if (task.originDepartmentId && ids.includes(task.originDepartmentId)) return true;
  return false;
}

export function getTaskAccess(user: TaskAccessUser, task: TaskAccessRecord) {
  const isAdmin = hasAdminAccess(user);
  const isExecutingHead = user.role === 'HEAD' && !!user.departmentId && task.departmentId === user.departmentId;
  const isOriginHead = user.role === 'HEAD' && !!user.departmentId && task.originDepartmentId === user.departmentId;
  const isAnyHead = user.role === 'HEAD' && !!user.departmentId;
  const isPool = isUnclaimedDepartmentPool(task);
  const canClaim = isAnyHead && isPool;
  const isAssignee = isTaskAssignee(user.id, task);
  const isCreator = task.creatorId === user.id;
  const canManage = isAdmin || isExecutingHead || isOriginHead;
  const grantedView = hasGrantedDepartmentView(user, task);
  const canView = canManage || isAssignee || isCreator || canClaim || grantedView;
  const canEdit = canManage || isCreator;
  const canChangeStatus = canManage || isAssignee || isCreator;
  const canUpload = canManage || isAssignee || isCreator;
  const canDelete = canManage || isCreator;
  const canMulti = isAdmin || !!user.canMultiAssign;
  // Admins / executing head as before; creator may assign when granted multi-assign.
  const canAssign = isAdmin || isExecutingHead || (isCreator && canMulti);

  return {
    canView,
    canManage,
    canClaim,
    canAssign,
    canMultiAssign: canMulti,
    canEdit,
    canChangeStatus,
    canUpload,
    canDelete,
    isAssignee,
    isCreator,
    isCreatorOnly: isCreator && !isAssignee && !canManage,
    isUnclaimedPool: isPool,
    isGrantedView: grantedView && !canManage && !isAssignee && !isCreator,
  };
}

/** Filter fragment: unclaimed pool tasks (no executing department yet). */
export const UNCLAIMED_POOL_FILTER = {
  departmentId: null,
  assigneeId: null,
} as const;

export function buildHeadTaskListFilter(
  departmentId: string,
  userId: string,
  scope: string | null,
) {
  if (scope === 'assigned') {
    return assignedToUserFilter(userId);
  }
  if (scope === 'created') {
    return { creatorId: userId };
  }
  if (scope === 'incoming') {
    return {
      OR: [
        { departmentId },
        { ...UNCLAIMED_POOL_FILTER },
      ],
    };
  }
  if (scope === 'outgoing') {
    return {
      originDepartmentId: departmentId,
      NOT: { departmentId },
    };
  }
  return {
    OR: [
      { departmentId },
      { originDepartmentId: departmentId },
      { creatorId: userId },
      { ...UNCLAIMED_POOL_FILTER },
    ],
  };
}

export function buildEmployeeTaskListFilter(userId: string, scope: string | null) {
  if (scope === 'assigned') {
    return assignedToUserFilter(userId);
  }
  if (scope === 'created') {
    return { creatorId: userId };
  }
  return {
    OR: [
      { assigneeId: userId },
      { assignees: { some: { userId } } },
      { creatorId: userId },
    ],
  };
}

/**
 * Role list filter plus optional department view grants.
 * Grants apply only to broad scopes (not assigned/created/incoming/outgoing).
 */
export function buildRoleTaskListFilter(opts: {
  role: string;
  userId: string;
  departmentId: string | null;
  scope: string | null;
  grantedDepartmentIds: string[];
}): Record<string, unknown> {
  const { role, userId, departmentId, scope, grantedDepartmentIds } = opts;
  const broadScope = !scope || scope === 'dept';
  const applyGrants = broadScope && grantedDepartmentIds.length > 0;
  const grantFilter = applyGrants ? buildGrantedDeptTaskListFilter(grantedDepartmentIds) : null;

  if (role === 'EMPLOYEE') {
    return mergeTaskOrFilters(buildEmployeeTaskListFilter(userId, scope), grantFilter);
  }
  if (role === 'HEAD' && departmentId) {
    return mergeTaskOrFilters(buildHeadTaskListFilter(departmentId, userId, scope), grantFilter);
  }
  if (grantFilter) {
    return mergeTaskOrFilters(buildEmployeeTaskListFilter(userId, scope), grantFilter);
  }
  return buildEmployeeTaskListFilter(userId, scope);
}
