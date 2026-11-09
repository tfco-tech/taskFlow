'use client';

import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { useTranslation } from '@/context/locale-context';
import { cn } from '@/lib/utils';

type FileDropZoneProps = {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  showHint?: boolean;
  hintKey?: string;
  /** Also take files pasted (Ctrl+V) into any field inside the zone. */
  acceptPaste?: boolean;
  className?: string;
  children: ReactNode;
};

/** Only OS file drags count; in-page drags such as Kanban cards carry text and pass through. */
function isFileDrag(e: DragEvent) {
  return Array.from(e.dataTransfer.types).includes('Files');
}

export function filesFromPaste(e: ClipboardEvent): File[] {
  // Spreadsheets also put a picture of the cells on the clipboard; those pastes must stay text.
  if (e.clipboardData.getData('text/plain')) return [];
  return Array.from(e.clipboardData.files);
}

export function FileDropZone({
  onFiles,
  disabled,
  showHint,
  hintKey = 'common.dropFilesHint',
  acceptPaste,
  className,
  children,
}: FileDropZoneProps) {
  const { t } = useTranslation();
  const [active, setActive] = useState(false);
  // dragenter/dragleave also fire for every child element, so count depth to avoid flicker.
  const depth = useRef(0);

  function handleDragEnter(e: DragEvent) {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    if (disabled) return;
    depth.current += 1;
    setActive(true);
  }

  function handleDragOver(e: DragEvent) {
    if (!isFileDrag(e)) return;
    // Always prevent default: otherwise the browser navigates away to open the dropped file.
    e.preventDefault();
    e.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
  }

  function handleDragLeave(e: DragEvent) {
    if (!isFileDrag(e) || disabled) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setActive(false);
  }

  function handleDrop(e: DragEvent) {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    depth.current = 0;
    setActive(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) onFiles(files);
  }

  function handlePaste(e: ClipboardEvent) {
    if (!acceptPaste || disabled) return;
    const files = filesFromPaste(e);
    if (files.length === 0) return;
    e.preventDefault();
    onFiles(files);
  }

  return (
    <div
      className={cn('relative', className)}
      onPaste={handlePaste}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {children}
      {showHint && !disabled && (
        <p className="text-[11px] text-muted-foreground">{t(hintKey)}</p>
      )}
      {active && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-primary/10 text-sm font-medium text-primary backdrop-blur-[1px]">
          <Upload className="h-4 w-4" />
          {t('common.dropFilesHere')}
        </div>
      )}
    </div>
  );
}
