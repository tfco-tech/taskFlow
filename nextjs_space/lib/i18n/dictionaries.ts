import ua from '@/messages/ua.json';
import ru from '@/messages/ru.json';
import en from '@/messages/en.json';
import type { Locale } from './types';
import type { Messages } from './get-message';

const dictionaries: Record<Locale, Messages> = { ua, ru, en };

export function getDictionary(locale: Locale): Messages {
  return dictionaries[locale] ?? dictionaries.ua;
}

export const STATUS_KEYS = ['TODO', 'NEW', 'IN_PROGRESS', 'REVIEW', 'DONE', 'REJECTED', 'PROBLEM'] as const;
export const PRIORITY_KEYS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const ROLE_KEYS = ['ADMIN', 'HEAD', 'EMPLOYEE'] as const;

export type StatusKey = (typeof STATUS_KEYS)[number];
export type PriorityKey = (typeof PRIORITY_KEYS)[number];
export type RoleKey = (typeof ROLE_KEYS)[number];
