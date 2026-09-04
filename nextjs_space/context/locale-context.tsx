'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_LOCALE,
  LOCALE_HTML_LANG,
  LOCALE_STORAGE_KEY,
  type Locale,
} from '@/lib/i18n/types';
import { getDictionary, STATUS_KEYS, PRIORITY_KEYS, ROLE_KEYS } from '@/lib/i18n/dictionaries';
import { getMessage, interpolate, type Messages } from '@/lib/i18n/get-message';

type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: TranslateFn;
  messages: Messages;
  statusLabels: Record<string, string>;
  statusDescriptions: Record<string, string>;
  priorityLabels: Record<string, string>;
  priorityDescriptions: Record<string, string>;
  roleLabels: Record<string, string>;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

function readStoredLocale(): Locale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored === 'ua' || stored === 'ru' || stored === 'en') return stored;
  } catch {}
  return DEFAULT_LOCALE;
}

function buildLabelMap(messages: Messages, prefix: string, keys: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    keys.map((key) => [key, getMessage(messages, `${prefix}.${key}`) ?? key])
  );
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setLocaleState(readStoredLocale());
    setMounted(true);
  }, []);

  const messages = useMemo(() => getDictionary(locale), [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
      document.documentElement.lang = LOCALE_HTML_LANG[next];
    } catch {}
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = LOCALE_HTML_LANG[locale];
  }, [locale, mounted]);

  const t = useCallback<TranslateFn>(
    (key, params) => {
      const value = getMessage(messages, key);
      if (value === undefined) return key;
      return interpolate(value, params);
    },
    [messages]
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      messages,
      statusLabels: buildLabelMap(messages, 'status', STATUS_KEYS),
      statusDescriptions: buildLabelMap(messages, 'statusDesc', STATUS_KEYS),
      priorityLabels: buildLabelMap(messages, 'priority', PRIORITY_KEYS),
      priorityDescriptions: buildLabelMap(messages, 'priorityDesc', PRIORITY_KEYS),
      roleLabels: buildLabelMap(messages, 'role', ROLE_KEYS),
    }),
    [locale, setLocale, t, messages]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useTranslation() {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useTranslation must be used within LocaleProvider');
  }
  return ctx;
}
