import { prisma } from '@/lib/prisma';

/** Match @login tokens (letters, digits, . _ -). */
const MENTION_RE = /(?:^|[\s([{])@([a-zA-Z0-9._-]+)/g;

/** Extract unique login handles from free text (without leading @). */
export function extractMentionLogins(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();
  const re = new RegExp(MENTION_RE.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const login = match[1].toLowerCase();
    if (login) found.add(login);
  }
  return [...found];
}

/** Resolve @logins to user ids (missing logins are ignored). */
export async function resolveMentionUserIds(text: string, excludeUserId?: string): Promise<string[]> {
  const logins = extractMentionLogins(text);
  if (logins.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { login: { in: logins, mode: 'insensitive' } },
    select: { id: true },
  });

  return users.map((u) => u.id).filter((id) => id !== excludeUserId);
}

export type MentionUserOption = {
  id: string;
  login: string;
  name: string;
};

/** Split text into plain / mention segments for rendering. */
export function splitMentionSegments(text: string): { type: 'text' | 'mention'; value: string }[] {
  if (!text) return [];
  const segments: { type: 'text' | 'mention'; value: string }[] = [];
  const re = /@([a-zA-Z0-9._-]+)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      segments.push({ type: 'text', value: text.slice(last, match.index) });
    }
    segments.push({ type: 'mention', value: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    segments.push({ type: 'text', value: text.slice(last) });
  }
  return segments;
}
