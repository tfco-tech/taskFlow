'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Link2,
  Unlink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { contentToEditorHtml, isNewsContentEmpty } from '@/lib/news-content';

type NewsMarkdownEditorProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
};

export function NewsMarkdownEditor({
  id = 'news-content',
  value,
  onChange,
  placeholder,
  required,
  className,
}: NewsMarkdownEditorProps) {
  const { t } = useTranslation();

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      }),
      Placeholder.configure({
        placeholder: placeholder || '',
      }),
    ],
    content: contentToEditorHtml(value),
    editorProps: {
      attributes: {
        id,
        class:
          'news-wysiwyg-editor focus:outline-none min-h-[10rem] px-3 py-2.5 text-sm leading-relaxed',
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChange(ed.isEmpty ? '' : ed.getHTML());
    },
  });

  if (!editor) {
    return (
      <div
        className={cn('h-40 animate-pulse rounded-lg border border-border bg-muted/30', className)}
      />
    );
  }

  const setLink = () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt(t('news.linkPrompt'), prev || 'https://');
    if (url === null) return;
    const trimmed = url.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
  };

  const tools = [
    {
      key: 'bold',
      icon: Bold,
      label: t('news.toolbarBold'),
      active: editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      key: 'italic',
      icon: Italic,
      label: t('news.toolbarItalic'),
      active: editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      key: 'h2',
      icon: Heading2,
      label: t('news.toolbarH2'),
      active: editor.isActive('heading', { level: 2 }),
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      key: 'ul',
      icon: List,
      label: t('news.toolbarUl'),
      active: editor.isActive('bulletList'),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      key: 'ol',
      icon: ListOrdered,
      label: t('news.toolbarOl'),
      active: editor.isActive('orderedList'),
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      key: 'link',
      icon: Link2,
      label: t('news.toolbarLink'),
      active: editor.isActive('link'),
      run: setLink,
    },
    {
      key: 'unlink',
      icon: Unlink,
      label: t('news.toolbarUnlink'),
      active: false,
      run: () => editor.chain().focus().unsetLink().run(),
    },
  ] as const;

  return (
    <div className={cn('overflow-hidden rounded-lg border border-border bg-background', className)}>
      <div className="flex flex-wrap gap-0.5 border-b border-border bg-muted/40 p-1.5">
        {tools.map(({ key, icon: Icon, label, active, run }) => (
          <Tooltip key={key}>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant={active ? 'secondary' : 'ghost'}
                size="icon-sm"
                className="h-8 w-8"
                onMouseDown={(e) => e.preventDefault()}
                onClick={run}
                aria-label={label}
                aria-pressed={active}
              >
                <Icon className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{label}</TooltipContent>
          </Tooltip>
        ))}
      </div>

      <EditorContent editor={editor} />

      <input
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        value={isNewsContentEmpty(value) ? '' : 'ok'}
        onChange={() => undefined}
        required={required}
      />
    </div>
  );
}
