import type { Prisma } from '@prisma/client';

/**
 * Who can use /offers, resolved in three layers (first match wins):
 *  1. User.offerRole — explicit per-user override (NONE / BUYER / OBSERVER / AFFILIATE).
 *  2. Department.offerRole — the user's department setting.
 *  3. Auto: departments already marked as buyers (forBuyerSlackRouting) → BUYER, otherwise NONE.
 * OBSERVER (e.g. head of buying) sees and comments on every request but cannot move stages.
 * Admins and super-admins always act as Affiliate Managers (see isOfferManager).
 * Client-safe except the Prisma `where` builders, which are plain objects.
 */

export const OFFER_ROLES = ['NONE', 'BUYER', 'OBSERVER', 'AFFILIATE'] as const;
export type OfferRoleKey = (typeof OFFER_ROLES)[number];

export function isOfferRole(v: unknown): v is OfferRoleKey {
  return typeof v === 'string' && (OFFER_ROLES as readonly string[]).includes(v);
}

/** Parse an API value: a role, or null/'' for "inherit". Returns undefined when invalid. */
export function parseOfferRoleInput(v: unknown): OfferRoleKey | null | undefined {
  if (v === null || v === '' || v === 'INHERIT' || v === 'AUTO') return null;
  return isOfferRole(v) ? v : undefined;
}

export type OfferDepartmentLike = { offerRole?: string | null; forBuyerSlackRouting?: boolean | null } | null | undefined;

export function departmentOfferRole(dept: OfferDepartmentLike): OfferRoleKey {
  if (!dept) return 'NONE';
  if (isOfferRole(dept.offerRole)) return dept.offerRole;
  return dept.forBuyerSlackRouting ? 'BUYER' : 'NONE';
}

export function effectiveOfferRole(user: { offerRole?: string | null; department?: OfferDepartmentLike }): OfferRoleKey {
  if (isOfferRole(user.offerRole)) return user.offerRole;
  return departmentOfferRole(user.department);
}

/** Department filter matching departments whose (auto or explicit) role is `role`. */
function departmentRoleWhere(role: OfferRoleKey): Prisma.DepartmentWhereInput {
  if (role === 'BUYER') {
    return { OR: [{ offerRole: 'BUYER' }, { offerRole: null, forBuyerSlackRouting: true }] };
  }
  return { offerRole: role };
}

/** Users whose effective role is `role` (admins are not included — they act as managers anyway). */
export function usersWithOfferRoleWhere(role: Exclude<OfferRoleKey, 'NONE'>): Prisma.UserWhereInput {
  return {
    OR: [{ offerRole: role }, { offerRole: null, department: departmentRoleWhere(role) }],
  };
}
