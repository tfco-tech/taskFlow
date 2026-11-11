import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { effectiveOfferRole, usersWithOfferRoleWhere } from '@/lib/offer-roles';
import {
  canUseOffers,
  isOfferManager,
  type OfferSessionUser,
  type OfferStage,
} from '@/lib/offer-stages';

export type OfferAccessUser = {
  id: string;
  role: string;
  isSuperAdmin: boolean;
  canRequestOffers: boolean;
  isAffiliateManager: boolean;
  departmentId: string | null;
  /** OBSERVER role (e.g. head of buying): sees and comments on every request, no stage changes. */
  canViewAllOffers: boolean;
  /** The user's department lets its buyers see each other's requests. */
  sharesDepartmentRequests: boolean;
};

type OfferProfile = Omit<OfferAccessUser, 'id' | 'role' | 'isSuperAdmin'>;

const NO_PROFILE: OfferProfile = {
  canRequestOffers: false,
  isAffiliateManager: false,
  canViewAllOffers: false,
  departmentId: null,
  sharesDepartmentRequests: false,
};

/** Offer role and department sharing, read from the DB so changes apply without re-login. */
async function loadOfferProfile(userId: string | undefined | null): Promise<OfferProfile> {
  if (!userId) return NO_PROFILE;
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      offerRole: true,
      departmentId: true,
      department: { select: { offerRole: true, forBuyerSlackRouting: true, offerShareRequests: true } },
    },
  });
  if (!row) return NO_PROFILE;
  const role = effectiveOfferRole(row);
  return {
    // Observers may also file their own requests.
    canRequestOffers: role === 'BUYER' || role === 'OBSERVER',
    isAffiliateManager: role === 'AFFILIATE',
    canViewAllOffers: role === 'OBSERVER',
    departmentId: row.departmentId,
    sharesDepartmentRequests: role === 'BUYER' && !!row.departmentId && !!row.department?.offerShareRequests,
  };
}

/** Offer flags from the user's own role or their department's (read from the DB, so no re-login is needed). */
export async function loadOfferFlags(
  userId: string | undefined | null,
): Promise<{ canRequestOffers: boolean; isAffiliateManager: boolean }> {
  const p = await loadOfferProfile(userId);
  return { canRequestOffers: p.canRequestOffers, isAffiliateManager: p.isAffiliateManager };
}

/** Session user + DB flags; null if the user may not use /offers at all. */
export async function resolveOfferAccessUser(sessionUser: {
  id?: string;
  role?: string;
  isSuperAdmin?: boolean;
} | null | undefined): Promise<OfferAccessUser | null> {
  if (!sessionUser?.id) return null;
  const user: OfferAccessUser = {
    id: sessionUser.id,
    role: sessionUser.role ?? 'EMPLOYEE',
    isSuperAdmin: !!sessionUser.isSuperAdmin,
    ...(await loadOfferProfile(sessionUser.id)),
  };
  return canUseOffers(user as OfferSessionUser) ? user : null;
}

export type OfferAccessRecord = {
  buyerId: string;
  managerId: string | null;
  stage: OfferStage | string;
  /** Needed to decide department sharing; load with `offerAccessInclude`. */
  buyer?: { departmentId: string | null } | null;
};

/** Include for loading a request together with what getOfferAccess needs. */
export const offerAccessInclude = { buyer: { select: { departmentId: true } } } satisfies Prisma.OfferRequestInclude;

export type OfferAccess = {
  canView: boolean;
  canEdit: boolean;
  canChangeStage: boolean;
  canComment: boolean;
  canDelete: boolean;
  isManager: boolean;
  /** True when visible only because a teammate from the same department filed it. */
  viaDepartment: boolean;
};

export function getOfferAccess(user: OfferAccessUser, req: OfferAccessRecord): OfferAccess {
  const manager = isOfferManager(user);
  const isBuyer = req.buyerId === user.id;
  const teammate =
    !manager &&
    !user.canViewAllOffers &&
    !isBuyer &&
    user.sharesDepartmentRequests &&
    !!user.departmentId &&
    req.buyer?.departmentId === user.departmentId;
  const observer = !manager && !isBuyer && user.canViewAllOffers;
  const canView = manager || isBuyer || teammate || observer;
  // The buyer may fix their request until a manager picks it up; teammates only view and comment.
  const buyerEditable = req.stage === 'NEW';
  return {
    canView,
    canEdit: manager || (isBuyer && buyerEditable),
    canChangeStage: manager,
    canComment: canView,
    canDelete: manager || (isBuyer && req.stage === 'NEW'),
    isManager: manager,
    viaDepartment: teammate,
  };
}

/**
 * Prisma `where` for the list endpoint: managers and observers see all; buyers see their own,
 * plus their department's requests when the department shares them.
 */
export function offerListScope(user: OfferAccessUser): Prisma.OfferRequestWhereInput {
  if (isOfferManager(user) || user.canViewAllOffers) return {};
  if (user.sharesDepartmentRequests && user.departmentId) {
    return { OR: [{ buyerId: user.id }, { buyer: { departmentId: user.departmentId } }] };
  }
  return { buyerId: user.id };
}

/**
 * Default manager for new requests: the head of the Affiliate department
 * (a department whose offer role is AFFILIATE). The head must be active and still
 * act as an Affiliate Manager (no personal override to another role), or be an admin.
 * With several affiliate departments, the oldest one wins. Null when none fits.
 */
export async function defaultOfferManagerId(): Promise<string | null> {
  const depts = await prisma.department.findMany({
    where: { offerRole: 'AFFILIATE', headId: { not: null } },
    orderBy: { createdAt: 'asc' },
    select: { head: { select: { id: true, isActive: true, offerRole: true, role: true, isSuperAdmin: true } } },
  });
  for (const d of depts) {
    const h = d.head;
    if (!h || !h.isActive) continue;
    const admin = h.role === 'ADMIN' || h.isSuperAdmin;
    if (admin || h.offerRole === null || h.offerRole === 'AFFILIATE') return h.id;
  }
  return null;
}

/** All active Affiliate Managers (notification fallback when no manager is assigned). */
export async function listAffiliateManagerIds(): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: { isActive: true, ...usersWithOfferRoleWhere('AFFILIATE') },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}
