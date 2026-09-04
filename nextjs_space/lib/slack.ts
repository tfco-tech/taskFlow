/**
 * Slack Web API helpers for silence | TaskFlow bot DMs.
 * Requires SLACK_BOT_TOKEN (xoxb-...). If unset, Slack send is a no-op.
 */

const SLACK_API = 'https://slack.com/api';

export function isSlackConfigured(): boolean {
  return Boolean(process.env.SLACK_BOT_TOKEN?.trim());
}

async function slackApi<T extends { ok: boolean; error?: string }>(
  method: string,
  body: Record<string, unknown>,
): Promise<T | null> {
  const token = process.env.SLACK_BOT_TOKEN?.trim();
  if (!token) return null;

  const res = await fetch(`${SLACK_API}/${method}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as T;
  if (!data.ok) {
    console.error(`Slack API ${method} failed:`, data.error ?? data);
    return null;
  }
  return data;
}

/** Open (or reuse) a DM channel with a Slack user ID (U…). */
export async function openSlackDm(slackUserId: string): Promise<string | null> {
  const data = await slackApi<{ ok: boolean; channel?: { id: string }; error?: string }>(
    'conversations.open',
    { users: slackUserId },
  );
  return data?.channel?.id ?? null;
}

export type SlackBlock = Record<string, unknown>;

export async function postSlackMessage(opts: {
  channel: string;
  text: string;
  blocks?: SlackBlock[];
}): Promise<boolean> {
  const data = await slackApi<{ ok: boolean; error?: string }>('chat.postMessage', {
    channel: opts.channel,
    text: opts.text,
    blocks: opts.blocks,
    unfurl_links: false,
    unfurl_media: false,
  });
  return Boolean(data?.ok);
}

/** Send a DM to a user by their Slack member ID. */
export async function sendSlackDm(opts: {
  slackUserId: string;
  text: string;
  blocks?: SlackBlock[];
}): Promise<boolean> {
  if (!isSlackConfigured()) return false;
  const slackId = opts.slackUserId.trim();
  if (!slackId) return false;

  // Prefer opening a DM; fall back to posting directly to the user ID.
  const channel = (await openSlackDm(slackId)) ?? slackId;
  return postSlackMessage({
    channel,
    text: opts.text,
    blocks: opts.blocks,
  });
}
