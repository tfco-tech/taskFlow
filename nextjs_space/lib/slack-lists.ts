/**
 * Slack Lists helpers for domain-alert rows.
 * Requires SLACK_BOT_TOKEN with lists:read + lists:write.
 */

import { isSlackConfigured } from '@/lib/slack';

const SLACK_API = 'https://slack.com/api';

/** Fixed column keys shared by all buyer department Lists. */
export const DOMAIN_ALERT_LIST_KEYS = [
  'date_time',
  'domain',
  'campaign_id',
  'account_id',
  'sub3',
  'buyer',
  'detail',
] as const;

export type DomainAlertListKey = (typeof DOMAIN_ALERT_LIST_KEYS)[number];

type SlackListColumn = {
  id: string;
  key: string;
  name?: string;
  type: string;
};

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

/** Accept bare F… or a lists/…/F… URL fragment. */
export function normalizeSlackListId(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  const fromPath = /(?:^|\/)(F[A-Z0-9]+)\b/i.exec(s);
  if (fromPath) return fromPath[1];
  return s;
}

function richTextField(columnId: string, text: string) {
  return {
    column_id: columnId,
    rich_text: [
      {
        type: 'rich_text',
        elements: [
          {
            type: 'rich_text_section',
            elements: [{ type: 'text', text: text || '—' }],
          },
        ],
      },
    ],
  };
}

function parseSchemaColumns(schema: unknown): SlackListColumn[] {
  if (!Array.isArray(schema)) return [];
  const out: SlackListColumn[] = [];
  for (const col of schema) {
    if (!col || typeof col !== 'object') continue;
    const c = col as Record<string, unknown>;
    const id = String(c.id ?? '').trim();
    const key = String(c.key ?? '').trim();
    const type = String(c.type ?? 'text').trim() || 'text';
    if (!id || !key) continue;
    out.push({ id, key, type, name: typeof c.name === 'string' ? c.name : undefined });
  }
  return out;
}

async function loadListSchema(listId: string): Promise<SlackListColumn[] | null> {
  // Prefer files.info — List files expose list_metadata.schema with key + id.
  const fileInfo = await slackApi<{
    ok: boolean;
    error?: string;
    file?: { list_metadata?: { schema?: unknown } };
  }>('files.info', { file: listId });

  const fromFile = parseSchemaColumns(fileInfo?.file?.list_metadata?.schema);
  if (fromFile.length > 0) return fromFile;

  // Fallback: read any existing row via items.list → items.info (includes list schema).
  const listed = await slackApi<{
    ok: boolean;
    error?: string;
    items?: Array<{ id?: string }>;
  }>('slackLists.items.list', { list_id: listId, limit: 1 });

  const firstId = listed?.items?.[0]?.id;
  if (!firstId) return fromFile.length ? fromFile : null;

  const info = await slackApi<{
    ok: boolean;
    error?: string;
    list?: { list_metadata?: { schema?: unknown } };
  }>('slackLists.items.info', { list_id: listId, id: firstId });

  const fromItem = parseSchemaColumns(info?.list?.list_metadata?.schema);
  return fromItem.length > 0 ? fromItem : null;
}

export async function resolveDomainAlertListColumns(
  listId: string,
): Promise<Record<DomainAlertListKey, SlackListColumn> | null> {
  const schema = await loadListSchema(listId);
  if (!schema?.length) return null;

  const byKey = new Map(schema.map((c) => [c.key, c]));
  const resolved = {} as Record<DomainAlertListKey, SlackListColumn>;
  for (const key of DOMAIN_ALERT_LIST_KEYS) {
    const col = byKey.get(key);
    if (!col) {
      console.error(`Slack List ${listId}: missing column key "${key}"`);
      return null;
    }
    resolved[key] = col;
  }
  return resolved;
}

export type DomainAlertListRow = {
  occurredAt: string;
  domain: string;
  campaignId: string;
  accountId: string;
  sub3: string;
  buyerSlackUserId: string;
  detail: string;
};

function formatDateTimeCell(iso: string): { dateOnly: string; display: string; unix: number } {
  const d = new Date(iso);
  const valid = !Number.isNaN(d.getTime());
  const when = valid ? d : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = when.getUTCFullYear();
  const mm = pad(when.getUTCMonth() + 1);
  const dd = pad(when.getUTCDate());
  const hh = pad(when.getUTCHours());
  const mi = pad(when.getUTCMinutes());
  return {
    dateOnly: `${yyyy}-${mm}-${dd}`,
    display: `${yyyy}-${mm}-${dd} ${hh}:${mi}`,
    unix: Math.floor(when.getTime() / 1000),
  };
}

function fieldForColumn(col: SlackListColumn, row: DomainAlertListRow) {
  const dt = formatDateTimeCell(row.occurredAt);

  switch (col.key as DomainAlertListKey) {
    case 'date_time': {
      if (col.type === 'date') return { column_id: col.id, date: [dt.dateOnly] };
      if (col.type === 'timestamp') return { column_id: col.id, timestamp: [dt.unix] };
      return richTextField(col.id, dt.display);
    }
    case 'domain':
      return richTextField(col.id, row.domain);
    case 'campaign_id':
      return richTextField(col.id, row.campaignId);
    case 'account_id':
      return richTextField(col.id, row.accountId);
    case 'sub3':
      return richTextField(col.id, row.sub3);
    case 'buyer': {
      if (col.type === 'user' || col.type === 'people') {
        return { column_id: col.id, user: [row.buyerSlackUserId] };
      }
      return richTextField(col.id, `<@${row.buyerSlackUserId}>`);
    }
    case 'detail':
      return richTextField(col.id, row.detail);
    default:
      return richTextField(col.id, '—');
  }
}

/** Append one domain-alert row to the department Slack List. */
export async function appendDomainAlertListItem(
  listIdRaw: string,
  row: DomainAlertListRow,
): Promise<boolean> {
  if (!isSlackConfigured()) return false;
  const listId = normalizeSlackListId(listIdRaw);
  if (!listId) return false;

  const columns = await resolveDomainAlertListColumns(listId);
  if (!columns) {
    console.error(`Slack List ${listId}: could not resolve domain-alert columns`);
    return false;
  }

  const initial_fields = DOMAIN_ALERT_LIST_KEYS.map((key) => fieldForColumn(columns[key], row));

  const created = await slackApi<{ ok: boolean; error?: string }>('slackLists.items.create', {
    list_id: listId,
    initial_fields,
  });
  return Boolean(created?.ok);
}
