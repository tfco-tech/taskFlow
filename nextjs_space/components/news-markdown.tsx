'use client';

import { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import DOMPurify from 'isomorphic-dompurify';
import { cn } from '@/lib/utils';
import { looksLikeHtml } from '@/lib/news-content';

type NewsMarkdownProps = {
  content: string;
  className?: string;
  compact?: boolean;
};

const markdownSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'del', 'input', 'section'],
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ['className']],
    span: [...(defaultSchema.attributes?.span ?? []), ['className']],
    input: [['type', 'checkbox'], ['disabled'], ['checked']],
    a: [...(defaultSchema.attributes?.a ?? []), ['target'], ['rel']],
  },
};

const purifyConfig = {
  ALLOWED_TAGS: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'a',
    'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote',
    'code', 'pre', 'hr', 'span',
  ],
  ALLOWED_ATTR: ['href', 'target', 'rel', 'class'],
};

/** Renders news body: HTML (WYSIWYG) or legacy Markdown. */
export function NewsMarkdown({ content, className, compact = false }: NewsMarkdownProps) {
  const text = content?.trim() ? content : '';
  const asHtml = looksLikeHtml(text);

  const safeHtml = useMemo(() => {
    if (!text || !asHtml) return '';
    return DOMPurify.sanitize(text, purifyConfig);
  }, [text, asHtml]);

  if (!text) return null;

  return (
    <div
      className={cn(
        'news-markdown text-sm leading-relaxed text-foreground/90',
        compact && 'news-markdown-compact line-clamp-2 text-muted-foreground',
        className,
      )}
    >
      {asHtml ? (
        <div dangerouslySetInnerHTML={{ __html: safeHtml }} />
      ) : (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[[rehypeSanitize, markdownSchema]]}
          components={{
            a: ({ href, children }) => (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ),
          }}
        >
          {text}
        </ReactMarkdown>
      )}
    </div>
  );
}

/** @deprecated use contentToPlainPreview from @/lib/news-content */
export { contentToPlainPreview as markdownToPlainPreview } from '@/lib/news-content';
