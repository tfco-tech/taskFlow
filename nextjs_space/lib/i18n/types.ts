export type Locale = 'ua' | 'ru' | 'en';

export const LOCALES: Locale[] = ['ua', 'ru', 'en'];

export const LOCALE_LABELS: Record<Locale, string> = {
  ua: 'UA',
  ru: 'RU',
  en: 'EN',
};

export const LOCALE_HTML_LANG: Record<Locale, string> = {
  ua: 'uk',
  ru: 'ru',
  en: 'en',
};

export const DEFAULT_LOCALE: Locale = 'ua';

export const LOCALE_STORAGE_KEY = 'taskflow_locale';
