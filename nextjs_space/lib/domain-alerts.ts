import { prisma } from '@/lib/prisma';
import { isSlackConfigured, sendSlackDm } from '@/lib/slack';
import { appendDomainAlertListItem, normalizeSlackListId } from '@/lib/slack-lists';
import { formatSlackName } from '@/lib/slack-name';

export type DomainAlertPayload = {
  event: string;
  occurred_at: string;
  domain: {
    name: string;
    keitaro_domain_id?: number | null;
  };
  campaign: {
    id?: number | string;
    acc?: string;
    sub3: string;
  };
  check: {
    status: string;
    detail?: string;
  };
};

export type DomainAlertBuyer = {
  login: string;
  name: string;
  slackName: string;
  slackUserId: string;
  slackListId: string;
};

export function parseDomainAlertBody(body: unknown): { ok: true; data: DomainAlertPayload } | { ok: false; details: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, details: 'body must be a JSON object' };
  }
  const b = body as Record<string, unknown>;

  if (b.event !== 'domain_down') {
    return { ok: false, details: 'event must be "domain_down"' };
  }
  if (typeof b.occurred_at !== 'string' || !b.occurred_at.trim()) {
    return { ok: false, details: 'occurred_at is required (ISO-8601)' };
  }

  const domain = b.domain;
  if (!domain || typeof domain !== 'object') {
    return { ok: false, details: 'domain is required' };
  }
  const domainName = String((domain as { name?: unknown }).name ?? '').trim();
  if (!domainName) {
    return { ok: false, details: 'domain.name is required' };
  }

  const campaign = b.campaign;
  if (!campaign || typeof campaign !== 'object') {
    return { ok: false, details: 'campaign is required' };
  }
  const sub3Raw = (campaign as { sub3?: unknown }).sub3;
  if (sub3Raw === undefined || sub3Raw === null) {
    return { ok: false, details: 'campaign.sub3 is required (may be empty string)' };
  }
  const sub3 = String(sub3Raw).trim();

  const check = b.check;
  if (!check || typeof check !== 'object') {
    return { ok: false, details: 'check is required' };
  }
  const status = String((check as { status?: unknown }).status ?? '').trim();
  if (status !== 'down' && status !== 'degraded') {
    return { ok: false, details: 'check.status must be "down" or "degraded"' };
  }

  const keitaroId = (domain as { keitaro_domain_id?: unknown }).keitaro_domain_id;
  const campaignId = (campaign as { id?: unknown }).id;
  const acc = (campaign as { acc?: unknown }).acc;
  const detail = (check as { detail?: unknown }).detail;

  return {
    ok: true,
    data: {
      event: 'domain_down',
      occurred_at: b.occurred_at.trim(),
      domain: {
        name: domainName,
        keitaro_domain_id:
          keitaroId === null || keitaroId === undefined
            ? null
            : typeof keitaroId === 'number'
              ? keitaroId
              : Number.isFinite(Number(keitaroId))
                ? Number(keitaroId)
                : null,
      },
      campaign: {
        id:
          campaignId === undefined || campaignId === null
            ? '?'
            : typeof campaignId === 'number'
              ? campaignId
              : String(campaignId),
        acc: acc === undefined || acc === null ? '' : String(acc),
        sub3,
      },
      check: {
        status,
        detail: detail === undefined || detail === null ? undefined : String(detail),
      },
    },
  };
}

/** Normalize Keitaro SAP-3 / marker to TaskFlow login key. */
export function normalizeSub3(sub3: string): string {
  return sub3.trim().toLowerCase();
}

export async function findBuyerBySub3(sub3: string): Promise<DomainAlertBuyer | null> {
  const login = normalizeSub3(sub3);
  if (!login) return null;

  const user = await prisma.user.findFirst({
    where: {
      login,
      isActive: true,
      department: { forBuyerSlackRouting: true },
    },
    select: {
      login: true,
      name: true,
      slackId: true,
      slackName: true,
      department: { select: { slackListId: true } },
    },
  });
  if (!user) return null;

  const slackUserId = (user.slackId ?? '').trim();
  const slackListId = normalizeSlackListId(user.department?.slackListId ?? '');
  if (!slackUserId || !slackListId) return null;

  return {
    login: user.login,
    name: user.name,
    slackName: formatSlackName(user.slackName),
    slackUserId,
    slackListId,
  };
}

export async function findTechLeadSlackId(): Promise<string | null> {
  const tech = await prisma.user.findFirst({
    where: { isTechLead: true, isActive: true },
    select: { slackId: true },
    orderBy: { updatedAt: 'desc' },
  });
  const id = (tech?.slackId ?? '').trim();
  return id || null;
}

function displayOrQuestion(value: unknown): string {
  if (value === undefined || value === null) return '?';
  const s = String(value).trim();
  return s || '?';
}

function displaySub3(sub3: string): string {
  return sub3.trim() ? sub3.trim() : 'не указан';
}

/** Map technical check.detail codes to plain Russian for buyers. */
const CHECK_DETAIL_RU: Record<string, string> = {
  ENOTFOUND: 'Домен не найден в DNS (сайт не открывается по этому адресу)',
  ETIMEDOUT: 'Сервер не ответил вовремя (таймаут)',
  ECONNABORTED: 'Соединение оборвалось во время проверки',
  ECONNREFUSED: 'Сервер отклонил соединение',
  ECONNRESET: 'Соединение было разорвано сервером',
  EHOSTUNREACH: 'Хост недоступен',
  ENETUNREACH: 'Сеть недоступна',
  EAI_AGAIN: 'Временная ошибка DNS (повторите позже)',
  CERT_HAS_EXPIRED: 'SSL-сертификат сайта истёк',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'Не удалось проверить SSL-сертификат сайта',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'Самоподписанный SSL-сертификат (недоверенный)',
  ERR_TLS_CERT_ALTNAME_INVALID: 'SSL-сертификат не соответствует домену',
  CERT_UNTRUSTED: 'SSL-сертификат не доверен',
};

function humanizeCheckDetail(detail: string): string {
  const raw = detail.trim();
  if (!raw) return raw;

  const upper = raw.toUpperCase();
  if (CHECK_DETAIL_RU[upper]) return CHECK_DETAIL_RU[upper];

  // Node often sends "Error: ENOTFOUND ..." or "getaddrinfo ENOTFOUND host"
  for (const [code, message] of Object.entries(CHECK_DETAIL_RU)) {
    if (upper.includes(code)) return message;
  }

  const httpMatch = /(?:HTTP\s*)?([1-5]\d{2})\b/i.exec(raw);
  if (httpMatch) {
    const code = Number(httpMatch[1]);
    if (code >= 500) return `Ошибка на стороне сервера сайта (HTTP ${code})`;
    if (code === 404) return `Страница не найдена (HTTP ${code})`;
    if (code === 403) return `Доступ запрещён (HTTP ${code})`;
    if (code === 401) return `Требуется авторизация (HTTP ${code})`;
    if (code >= 400) return `Ошибка ответа сайта (HTTP ${code})`;
  }

  if (/ssl|tls|certificate/i.test(raw)) {
    return 'Проблема с SSL-сертификатом сайта';
  }

  return `Техническая ошибка: ${raw}`;
}

/**
 * Slack user mention. Only `<@U…>` is valid — the `|label` form is NOT supported
 * for users and shows up as raw text (e.g. `<@U123|@Name>`).
 * Slack renders the member's workspace display name and notifies them.
 */
function buyerMentionMrkdwn(buyer: DomainAlertBuyer): string {
  return `<@${buyer.slackUserId}>`;
}

/** Slack mrkdwn text matching Domain Checker TG alert style (Russian labels as in TZ). */
export function buildDomainAlertMrkdwn(opts: {
  data: DomainAlertPayload;
  buyer: DomainAlertBuyer | null;
  forAdmin: boolean;
}): string {
  const { data, buyer, forAdmin } = opts;
  const lines: string[] = [];

  if (forAdmin) {
    lines.push(':exclamation: *Баер не определен* — сообщение админу');
  }

  lines.push(':warning: *ДОМЕН НЕ РАБОТАЕТ*');
  lines.push(`:globe_with_meridians: *Домен:* ${data.domain.name}`);
  lines.push(`:id: *кампании:* ${displayOrQuestion(data.campaign.id)}`);
  lines.push(`:id: *ID акаунта:* ${displayOrQuestion(data.campaign.acc)}`);
  lines.push(`:label: *Метка баера (sub3):* ${displaySub3(data.campaign.sub3)}`);

  if (buyer) {
    // Renders as clickable @DisplayName in Slack and tags the user.
    lines.push(`:bust_in_silhouette: ${buyerMentionMrkdwn(buyer)}`);
  } else {
    lines.push(':bust_in_silhouette: не указан');
  }

  if (data.check.detail?.trim()) {
    lines.push(`:clipboard: *Деталь:* ${humanizeCheckDetail(data.check.detail)}`);
  }

  return lines.join('\n');
}

export type DeliveredTarget = 'list' | 'dm' | 'admin_dm';

export async function deliverDomainAlert(opts: {
  text: string;
  data: DomainAlertPayload;
  buyer: DomainAlertBuyer | null;
}): Promise<{ ok: true; delivered: DeliveredTarget[] } | { ok: false; details: string }> {
  if (!isSlackConfigured()) {
    return { ok: false, details: 'SLACK_BOT_TOKEN is not configured' };
  }

  const { text, data, buyer } = opts;
  const blocks = [
    {
      type: 'section',
      text: { type: 'mrkdwn', text },
    },
  ];
  // Notification preview: strip bold markers; keep <@U…> so Slack can still resolve the mention.
  const fallback = text.replace(/\*/g, '');

  if (buyer) {
    const detailRaw = data.check.detail?.trim() || data.check.status;
    const detailHuman = humanizeCheckDetail(detailRaw);
    const [listOk, dmOk] = await Promise.all([
      appendDomainAlertListItem(buyer.slackListId, {
        occurredAt: data.occurred_at,
        domain: data.domain.name,
        campaignId: displayOrQuestion(data.campaign.id),
        accountId: displayOrQuestion(data.campaign.acc),
        sub3: data.campaign.sub3.trim() ? data.campaign.sub3.trim() : 'не указан',
        buyerSlackUserId: buyer.slackUserId,
        detail: detailHuman,
      }),
      sendSlackDm({ slackUserId: buyer.slackUserId, text: fallback, blocks }),
    ]);
    if (!listOk && !dmOk) {
      return { ok: false, details: 'failed to add Slack List row and send DM' };
    }
    if (!listOk) {
      return { ok: false, details: 'failed to add row to buyer department Slack List' };
    }
    if (!dmOk) {
      return { ok: false, details: 'failed to send buyer DM' };
    }
    return { ok: true, delivered: ['list', 'dm'] };
  }

  const adminId = await findTechLeadSlackId();
  if (!adminId) {
    return {
      ok: false,
      details: 'buyer unknown and no tech lead (star) with Slack ID configured',
    };
  }
  const adminOk = await sendSlackDm({ slackUserId: adminId, text: fallback, blocks });
  if (!adminOk) {
    return { ok: false, details: 'failed to send admin DM' };
  }
  return { ok: true, delivered: ['admin_dm'] };
}
