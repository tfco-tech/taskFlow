import {
  Link2,
  UsersRound,
  BriefcaseBusiness,
  ChartColumn,
  MessageSquare,
  FileText,
  ShoppingBag,
  Headphones,
  type LucideIcon,
} from 'lucide-react';
import type { Prisma } from '@prisma/client';

export type TeamProductIconKey =
  | 'link'
  | 'crm'
  | 'hr'
  | 'analytics'
  | 'chat'
  | 'docs'
  | 'shop'
  | 'support';

export const TEAM_PRODUCT_ICONS: Array<{
  key: TeamProductIconKey;
  label: string;
  Icon: LucideIcon;
}> = [
  { key: 'link', label: 'Link', Icon: Link2 },
  { key: 'crm', label: 'CRM', Icon: BriefcaseBusiness },
  { key: 'hr', label: 'HR', Icon: UsersRound },
  { key: 'analytics', label: 'Analytics', Icon: ChartColumn },
  { key: 'chat', label: 'Chat', Icon: MessageSquare },
  { key: 'docs', label: 'Docs', Icon: FileText },
  { key: 'shop', label: 'Shop', Icon: ShoppingBag },
  { key: 'support', label: 'Support', Icon: Headphones },
];

const iconMap = Object.fromEntries(
  TEAM_PRODUCT_ICONS.map((item) => [item.key, item.Icon]),
) as Record<TeamProductIconKey, LucideIcon>;

export function getTeamProductIcon(iconKey: string | null | undefined): LucideIcon {
  if (iconKey && iconKey in iconMap) return iconMap[iconKey as TeamProductIconKey];
  return Link2;
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeProductUrl(value: string): string {
  return value.trim();
}

export const teamProductInclude = {
  departments: {
    include: { department: { select: { id: true, name: true } } },
  },
} satisfies Prisma.TeamProductInclude;

/** Active products visible to a user: unrestricted (no depts) or matching department. */
export function accessibleProductsWhere(
  departmentId: string | null | undefined,
): Prisma.TeamProductWhereInput {
  return {
    isActive: true,
    OR: [
      { departments: { none: {} } },
      ...(departmentId
        ? [{ departments: { some: { departmentId } } }]
        : []),
    ],
  };
}

export function parseDepartmentIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((id) => String(id).trim()).filter(Boolean))];
}
