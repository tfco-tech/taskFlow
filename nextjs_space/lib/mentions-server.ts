import { prisma } from '@/lib/prisma';
import { extractMentionLogins } from '@/lib/mentions';

/** Resolve @logins to user ids (missing logins are ignored). Use only from API/server code. */
export async function resolveMentionUserIds(text: string, excludeUserId?: string): Promise<string[]> {
  const logins = extractMentionLogins(text);
  if (logins.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { login: { in: logins, mode: 'insensitive' } },
    select: { id: true },
  });

  return users.map((u) => u.id).filter((id) => id !== excludeUserId);
}
