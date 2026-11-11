'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { normalizeGeoList } from '@/lib/offer-stages';
import { useTranslation } from '@/context/locale-context';

/** Quick picks shown under the field; any other code can be typed. */
const POPULAR_GEO = ['UA', 'PL', 'DE', 'KZ', 'CZ', 'RO', 'IT', 'ES', 'FR', 'BR'];

/** Tag-style GEO picker: Enter / comma / space turns the typed code into a chip. */
export function OfferGeoInput({
  value,
  onChange,
  id,
  showSuggestions = true,
}: {
  value: string[];
  onChange: (geo: string[]) => void;
  id?: string;
  showSuggestions?: boolean;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');

  function commit(text: string) {
    const added = normalizeGeoList(text);
    if (added.length) onChange(normalizeGeoList([...value, ...added]));
    setDraft('');
  }

  function toggle(code: string) {
    onChange(value.includes(code) ? value.filter((g) => g !== code) : [...value, code]);
  }

  const suggestions = POPULAR_GEO.filter((g) => !value.includes(g));

  return (
    <div className="space-y-2">
      <div
        className={cn(
          'flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background px-2 py-1.5',
          'focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:ring-offset-background',
        )}
        onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}
      >
        {value.map((g) => (
          <span key={g} className="inline-flex items-center gap-1 rounded-md bg-primary/10 py-0.5 pl-2 pr-1 text-xs font-semibold text-primary">
            {g}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggle(g);
              }}
              className="rounded p-0.5 hover:bg-primary/20"
              aria-label={t('offers.geoRemove', { geo: g })}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;\s]/.test(v)) commit(v);
            else setDraft(v.toUpperCase());
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              e.preventDefault();
              commit(draft);
            } else if (e.key === 'Backspace' && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => draft.trim() && commit(draft)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (/[,;\s]/.test(text)) {
              e.preventDefault();
              commit(text);
            }
          }}
          placeholder={value.length ? '' : t('offers.geoPlaceholder')}
          className="min-w-[80px] flex-1 bg-transparent py-0.5 text-sm uppercase outline-none placeholder:normal-case placeholder:text-muted-foreground"
          maxLength={12}
          autoComplete="off"
        />
      </div>
      {showSuggestions && suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-xs text-muted-foreground">{t('offers.geoPopular')}</span>
          {suggestions.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => toggle(g)}
              className="rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
            >
              + {g}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
