import { marked } from 'marked';

/** True when content is empty for form validation / UI. */
export function isNewsContentEmpty(content: string | null | undefined): boolean {
  if (!content?.trim()) return true;
  const text = content
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length === 0;
}

export function looksLikeHtml(content: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(content.trim());
}

/** HTML for TipTap; converts legacy Markdown once when needed. */
export function contentToEditorHtml(content: string): string {
  const raw = content?.trim() ?? '';
  if (!raw) return '';
  if (looksLikeHtml(raw)) return raw;
  marked.setOptions({ breaks: true, gfm: true });
  return marked.parse(raw, { async: false }) as string;
}

/** Plain excerpt for list cards (HTML or Markdown). */
export function contentToPlainPreview(content: string, maxLen = 160): string {
  let plain = content ?? '';
  if (looksLikeHtml(plain)) {
    plain = plain
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/p>/gi, ' ')
      .replace(/<\/li>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"');
  } else {
    plain = plain
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[[^\]]*]\([^)]+\)/g, ' ')
      .replace(/\[([^\]]+)]\([^)]+\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^[>\-*+]\s+/gm, '')
      .replace(/^\d+\.\s+/gm, '')
      .replace(/[*_~|]/g, '');
  }
  plain = plain.replace(/\s+/g, ' ').trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen - 1)}…`;
}
