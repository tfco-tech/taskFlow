'use client';

import { Copy, ExternalLink, Send, Slack } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/context/locale-context';
import { formatSlackName } from '@/lib/slack-name';

export type OfferBuyerContact = {
  id: string;
  name: string;
  login: string;
  slackId?: string | null;
  slackName?: string | null;
  telegram?: string | null;
  department?: { id: string; name: string } | null;
};

/** `@handle` or `t.me/handle` → https://t.me/handle; phone numbers and other values get no link. */
function telegramUrl(value: string): string | null {
  const v = value.trim().replace(/^https?:\/\/(www\.)?t\.me\//i, '').replace(/^@/, '');
  return /^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(v) ? `https://t.me/${v}` : null;
}

/** Opens a DM with the user in the Slack workspace the viewer is signed in to. */
function slackDmUrl(slackId: string): string | null {
  const id = slackId.trim();
  return /^[UW][A-Z0-9]{4,}$/.test(id) ? `https://slack.com/app_redirect?channel=${id}` : null;
}

function ContactRow({
  icon,
  label,
  value,
  href,
  openLabel,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  href: string | null;
  openLabel: string;
}) {
  const { t } = useTranslation();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('users.copied', { label }));
    } catch {
      toast.error(t('common.error'));
    }
  }
  return (
    <div className="group flex items-center gap-2.5 rounded-lg px-1 py-1 -mx-1 transition-colors hover:bg-muted/50">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] leading-none text-muted-foreground">{label}</p>
        <p className="mt-1 truncate text-sm">{value}</p>
      </div>
      <Button size="icon-sm" variant="ghost" className="h-7 w-7 min-h-7 min-w-7 text-muted-foreground" onClick={() => void copy()} aria-label={t('offers.copy')} title={t('offers.copy')}>
        <Copy className="h-3.5 w-3.5" />
      </Button>
      {href && (
        <Button size="icon-sm" variant="ghost" className="h-7 w-7 min-h-7 min-w-7 text-muted-foreground" asChild>
          <a href={href} target="_blank" rel="noreferrer noopener" aria-label={openLabel} title={openLabel}>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </Button>
      )}
    </div>
  );
}

/** Who filed the request and how to reach them — shown to the Affiliate Manager. */
export function OfferBuyerContacts({ buyer }: { buyer: OfferBuyerContact }) {
  const { t } = useTranslation();
  const slackHandle = formatSlackName(buyer.slackName);
  const slackHref = buyer.slackId ? slackDmUrl(buyer.slackId) : null;
  const telegram = buyer.telegram?.trim() ?? '';
  const hasAny = !!(slackHandle || buyer.slackId || telegram);

  return (
    <div className="space-y-2">
      <div className="pb-1">
        <p className="text-sm font-medium">{buyer.name}</p>
        <p className="text-xs text-muted-foreground">
          @{buyer.login}
          {buyer.department?.name ? ` · ${buyer.department.name}` : ''}
        </p>
      </div>
      {(slackHandle || buyer.slackId) && (
        <ContactRow
          icon={<Slack className="h-3.5 w-3.5" />}
          label="Slack"
          value={slackHandle || String(buyer.slackId)}
          href={slackHref}
          openLabel={t('offers.openSlack')}
        />
      )}
      {telegram && (
        <ContactRow
          icon={<Send className="h-3.5 w-3.5" />}
          label="Telegram"
          value={telegram}
          href={telegramUrl(telegram)}
          openLabel={t('offers.openTelegram')}
        />
      )}
      {!hasAny && <p className="text-xs text-muted-foreground">{t('offers.noContacts')}</p>}
    </div>
  );
}
