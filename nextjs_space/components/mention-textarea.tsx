'use client';

import { useMemo, useRef, useState, type KeyboardEvent, type TextareaHTMLAttributes } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

export type MentionOption = {
  id: string;
  login: string;
  name: string;
};

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & {
  value: string;
  onChange: (value: string) => void;
  users: MentionOption[];
  className?: string;
};

function activeMentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = before.match(/(^|[\s([{])@([a-zA-Z0-9._-]*)$/);
  if (!match) return null;
  const atIndex = before.lastIndexOf('@');
  return { start: atIndex, query: match[2].toLowerCase() };
}

/** Textarea with @login autocomplete from the users list. */
export function MentionTextarea({ value, onChange, users, className, onKeyDown, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [start, setStart] = useState(0);
  const [active, setActive] = useState(0);

  const suggestions = useMemo(() => {
    if (!open) return [];
    return users
      .filter((u) => {
        const login = (u.login || '').toLowerCase();
        const name = (u.name || '').toLowerCase();
        return !query || login.includes(query) || name.includes(query);
      })
      .slice(0, 8);
  }, [open, query, users]);

  function refreshMentionState(nextValue: string, caret: number) {
    const mention = activeMentionQuery(nextValue, caret);
    if (!mention) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setStart(mention.start);
    setQuery(mention.query);
    setActive(0);
  }

  function insertMention(user: MentionOption) {
    const el = ref.current;
    const caret = el?.selectionStart ?? value.length;
    const before = value.slice(0, start);
    const after = value.slice(caret);
    const inserted = `@${user.login} `;
    const next = `${before}${inserted}${after}`;
    onChange(next);
    setOpen(false);
    requestAnimationFrame(() => {
      if (!el) return;
      const pos = before.length + inserted.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (open && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(suggestions[active]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }
    }
    onKeyDown?.(e);
  }

  return (
    <div className="relative">
      <Textarea
        {...rest}
        ref={ref}
        value={value}
        className={className}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next);
          refreshMentionState(next, e.target.selectionStart ?? next.length);
        }}
        onClick={(e) => {
          const el = e.currentTarget;
          refreshMentionState(el.value, el.selectionStart ?? el.value.length);
        }}
        onKeyUp={(e) => {
          const el = e.currentTarget;
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
            refreshMentionState(el.value, el.selectionStart ?? el.value.length);
          }
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          // Delay so click on suggestion still registers.
          setTimeout(() => setOpen(false), 150);
        }}
      />
      {open && suggestions.length > 0 && (
        <ul
          className={cn(
            'absolute z-20 bottom-full mb-1 left-0 right-0 max-h-40 overflow-auto',
            'rounded-md border border-border bg-popover shadow-md py-1',
          )}
          role="listbox"
        >
          {suggestions.map((u, i) => (
            <li key={u.id}>
              <button
                type="button"
                className={cn(
                  'w-full text-left px-2.5 py-1.5 text-xs flex flex-col gap-0.5',
                  i === active ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60',
                )}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertMention(u);
                }}
              >
                <span className="font-medium truncate">{u.name}</span>
                <span className="text-muted-foreground truncate">@{u.login}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
