# News content editor

Department news body (`/news`) is edited with a **WYSIWYG** editor (TipTap). Authors see formatted text while typing — no raw Markdown like `**bold**` in the field.

## In-app editor

Create/edit dialog (`NewsMarkdownEditor`):

1. Toolbar: bold, italic, heading, lists, link / unlink
2. Rich text area — formatting is applied in place

Content is stored as **HTML** (sanitized on display). Legacy Markdown posts still render correctly; opening them in the editor converts Markdown to HTML once.

## Prompting an AI (optional)

If you paste from ChatGPT, ask for plain readable text or simple HTML paragraphs — or just paste plain text and format with the toolbar.

## Implementation notes

- Editor: `nextjs_space/components/news-markdown-editor.tsx` (TipTap)
- Helpers: `nextjs_space/lib/news-content.ts`
- Renderer: `nextjs_space/components/news-markdown.tsx` (HTML via DOMPurify, Markdown fallback)
- Styles: `.news-markdown` and `.news-wysiwyg-editor` in `nextjs_space/app/globals.css`
