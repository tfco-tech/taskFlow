'use client';

import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';
import { LOCALE_LABELS, LOCALES, type Locale } from '@/lib/i18n/types';
import { Languages } from 'lucide-react';

interface LanguageSwitcherProps {
  collapsed?: boolean;
  className?: string;
}

export function LanguageSwitcher({ collapsed = false, className }: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useTranslation();

  return (
    <div className={cn('space-y-2', className)}>
      {!collapsed && (
        <p className="px-2 text-xs font-medium text-muted-foreground flex items-center gap-1.5">
          <Languages className="h-3.5 w-3.5" />
          {t('nav.language')}
        </p>
      )}
      <div className={cn('flex gap-1', collapsed ? 'flex-col items-center' : 'px-1')}>
        {LOCALES.map((code: Locale) => (
          <button
            key={code}
            type="button"
            onClick={() => setLocale(code)}
            className={cn(
              'rounded-md text-xs font-semibold transition-colors',
              collapsed ? 'h-8 w-8' : 'flex-1 h-8',
              locale === code
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted/50 text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
            aria-label={LOCALE_LABELS[code]}
            title={LOCALE_LABELS[code]}
          >
            {LOCALE_LABELS[code]}
          </button>
        ))}
      </div>
    </div>
  );
}
