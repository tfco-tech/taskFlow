'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { getTeamProductIcon } from '@/lib/team-products';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

type SidebarProduct = {
  id: string;
  title: string;
  description: string | null;
  url: string;
  iconKey: string;
  isActive: boolean;
};

/** Compact list of team product shortcuts under main nav. */
export function SidebarProducts({
  collapsed,
  showManageLink = false,
}: {
  collapsed: boolean;
  /** Admin/superadmin: link to /products management page */
  showManageLink?: boolean;
}) {
  const { t } = useTranslation();
  const [products, setProducts] = useState<SidebarProduct[]>([]);

  const fetchData = useCallback(() => {
    fetch('/api/products')
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setProducts(list.filter((p: SidebarProduct) => p.isActive).slice(0, 6));
      })
      .catch(() => setProducts([]));
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useLiveRefresh(['products'], () => {
    fetchData();
  });

  if (products.length === 0) return null;

  if (collapsed) {
    return (
      <div className="mt-3 pt-3 border-t border-border space-y-1">
        {products.map((product) => {
          const Icon = getTeamProductIcon(product.iconKey);
          const tip = product.description
            ? `${product.title} — ${product.description}`
            : product.title;
          const linkEl = (
            <a
              href={product.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-lg px-3 py-2 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
            >
              <Icon className="h-5 w-5" />
            </a>
          );
          return (
            <Tooltip key={product.id}>
              <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
              <TooltipContent side="right" className="max-w-xs text-xs leading-relaxed">
                {tip}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mt-3 pt-3 border-t border-border px-1">
      <div className="flex items-center justify-between px-2 mb-1.5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {t('products.sidebarSection')}
        </p>
        {showManageLink && (
          <Link
            href="/products"
            className="text-xs text-primary hover:underline underline-offset-2"
          >
            {t('products.sidebarAll')}
          </Link>
        )}
      </div>
      <ul className="space-y-0.5">
        {products.map((product) => {
          const Icon = getTeamProductIcon(product.iconKey);
          const description = product.description?.trim() || '';
          return (
            <li key={product.id}>
              <div
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2 py-1.5',
                  'text-muted-foreground hover:bg-accent hover:text-foreground transition-colors duration-fast ease-standard',
                )}
              >
                <a
                  href={product.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 flex-1 items-center gap-2 text-sm"
                >
                  <Icon className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                  <span className="truncate flex-1">{product.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-50" aria-hidden />
                </a>
                {description ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="shrink-0 rounded-full p-1 text-muted-foreground/70 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={t('products.descriptionHint')}
                        onClick={(e) => e.preventDefault()}
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="max-w-xs text-xs leading-relaxed">
                      <p className="font-medium mb-0.5">{product.title}</p>
                      <p className="text-muted-foreground">{description}</p>
                    </TooltipContent>
                  </Tooltip>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
