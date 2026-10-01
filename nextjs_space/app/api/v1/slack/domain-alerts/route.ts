export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import {
  getBuyersSlackRoutingToken,
  isBuyersSlackRoutingAuthorized,
} from '@/lib/buyers-slack-auth';
import {
  buildDomainAlertMrkdwn,
  deliverDomainAlert,
  findBuyerBySub3,
  parseDomainAlertBody,
} from '@/lib/domain-alerts';

/**
 * Accept domain-down alerts from Domain Checker and send Slack messages
 * via the TaskFlow bot (SLACK_BOT_TOKEN).
 *
 * Auth: Authorization: Bearer <BUYERS_SLACK_ROUTING_TOKEN>
 * Docs: docs/BUYERS_SLACK_ROUTING.md
 */
export async function POST(req: NextRequest) {
  if (!getBuyersSlackRoutingToken()) {
    return NextResponse.json(
      { ok: false, error: 'routing_token_not_configured' },
      { status: 503 },
    );
  }
  if (!isBuyersSlackRoutingAuthorized(req)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'validation_error', details: 'invalid JSON body' },
      { status: 400 },
    );
  }

  const parsed = parseDomainAlertBody(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, error: 'validation_error', details: parsed.details },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const buyer = await findBuyerBySub3(data.campaign.sub3);
  const forAdmin = !buyer;
  const text = buildDomainAlertMrkdwn({ data, buyer, forAdmin });

  try {
    const result = await deliverDomainAlert({ text, data, buyer });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: 'slack_send_failed', details: result.details },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, delivered: result.delivered });
  } catch (e: any) {
    console.error('POST /api/v1/slack/domain-alerts', e);
    return NextResponse.json(
      { ok: false, error: 'server_error', details: String(e?.message ?? e) },
      { status: 500 },
    );
  }
}
