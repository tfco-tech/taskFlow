import { timingSafeEqual } from 'crypto';
import { NextRequest } from 'next/server';

/** Bearer token for external bots (domain checker → Slack routing). */
export function getBuyersSlackRoutingToken(): string {
  return (process.env.BUYERS_SLACK_ROUTING_TOKEN ?? '').trim();
}

export function isBuyersSlackRoutingAuthorized(req: NextRequest): boolean {
  const expected = getBuyersSlackRoutingToken();
  if (!expected) return false;

  const header = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const provided = match?.[1]?.trim() ?? '';
  if (!provided) return false;

  try {
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
