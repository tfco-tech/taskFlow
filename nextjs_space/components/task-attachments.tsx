'use client';

import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { FileDropZone } from '@/components/file-drop-zone';
import { Download, Eye, Paperclip, Trash2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isImageAttachment, isVideoAttachment, UPLOAD_ACCEPT } from '@/lib/content-type';

export type AttachmentRecord = {
  id?: string;
  fileName: string;
  contentType?: string;
  url?: string;
  previewUrl?: string;
};

type AttachmentListProps = {
  items: AttachmentRecord[];
  onRemove?: (index: number) => void;
  canRemove?: boolean;
  emptyLabel?: string;
  className?: string;
  compact?: boolean;
};

export function AttachmentList({
  items,
  onRemove,
  canRemove = true,
  emptyLabel,
  className,
  compact = false,
}: AttachmentListProps) {
  const [preview, setPreview] = useState<AttachmentRecord | null>(null);

  if (!items.length) {
    return emptyLabel ? <p className="text-xs text-muted-foreground py-1">{emptyLabel}</p> : null;
  }

  const mediaItems = items.filter(
    (a) =>
      (isImageAttachment(a.contentType, a.fileName) || isVideoAttachment(a.contentType, a.fileName)) &&
      (a.url || a.previewUrl),
  );
  const otherItems = items.filter((a) => !mediaItems.includes(a));

  const previewIsVideo = preview
    ? isVideoAttachment(preview.contentType, preview.fileName)
    : false;

  return (
    <>
      <div className={cn('space-y-3', className)}>
        {mediaItems.length > 0 && (
          <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
            {mediaItems.map((a) => {
              const src = a.url || a.previewUrl;
              const idx = items.indexOf(a);
              const isVideo = isVideoAttachment(a.contentType, a.fileName);
              return (
                <div
                  key={`${a.fileName}-${idx}`}
                  className="group relative rounded-lg border border-border overflow-hidden bg-muted/30"
                >
                  <button type="button" className="block w-full aspect-video" onClick={() => setPreview(a)}>
                    {isVideo ? (
                      <video src={src} className="h-full w-full object-cover" muted preload="metadata" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt={a.fileName} className="h-full w-full object-cover" />
                    )}
                  </button>
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-black/70 px-2 py-1.5">
                    <span className="text-[11px] text-white truncate flex-1">{a.fileName}</span>
                    <div className="flex shrink-0 gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="h-7 w-7 text-white hover:bg-white/20"
                        onClick={() => setPreview(a)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {canRemove && onRemove && (
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          className="h-7 w-7 text-white hover:bg-white/20"
                          onClick={() => onRemove(idx)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {otherItems.map((a) => {
          const idx = items.indexOf(a);
          return (
            <div
              key={`${a.fileName}-${idx}`}
              className="flex items-center justify-between rounded-md border border-border px-2.5 py-2 gap-2"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="text-xs truncate">{a.fileName}</span>
              </div>
              <div className="flex gap-0.5 shrink-0">
                {a.url && (
                  <a href={a.url} target="_blank" rel="noopener noreferrer">
                    <Button type="button" size="icon-sm" variant="ghost" className="h-7 w-7">
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  </a>
                )}
                {canRemove && onRemove && (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => onRemove(idx)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {preview && (preview.url || preview.previewUrl) && (
        <Dialog open onOpenChange={() => setPreview(null)}>
          <DialogContent className="max-w-4xl p-0 overflow-hidden">
            <DialogHeader className="p-4 pb-0">
              <DialogTitle className="text-base truncate pr-8">{preview.fileName}</DialogTitle>
            </DialogHeader>
            <div className="p-4 pt-2 flex justify-center bg-black/5 max-h-[80vh]">
              {previewIsVideo ? (
                <video
                  src={preview.url || preview.previewUrl}
                  controls
                  autoPlay
                  className="max-h-[70vh] max-w-full rounded-md"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview.url || preview.previewUrl}
                  alt={preview.fileName}
                  className="max-h-[70vh] max-w-full object-contain rounded-md"
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

type TaskFileUploadFieldProps = {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  label?: string;
  hint?: string;
  uploadLabel?: string;
  emptyLabel?: string;
};

export function TaskFileUploadField({
  files,
  onChange,
  disabled,
  label,
  hint,
  uploadLabel,
  emptyLabel,
}: TaskFileUploadFieldProps) {
  const [previews, setPreviews] = useState<Record<string, string>>({});

  useEffect(() => {
    const next: Record<string, string> = {};
    files.forEach((file, i) => {
      const key = `${file.name}-${file.size}-${i}`;
      if (isImageAttachment(file.type, file.name) || isVideoAttachment(file.type, file.name)) {
        next[key] = URL.createObjectURL(file);
      }
    });
    setPreviews((prev) => {
      Object.values(prev).forEach((url) => URL.revokeObjectURL(url));
      return next;
    });
    return () => {
      Object.values(next).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);

  function addFiles(added: File[]) {
    if (added.length > 0) onChange([...files, ...added]);
  }

  function removeAt(index: number) {
    onChange(files.filter((_, i) => i !== index));
  }

  const items: AttachmentRecord[] = files.map((file, i) => ({
    fileName: file.name,
    contentType: file.type,
    previewUrl: previews[`${file.name}-${file.size}-${i}`],
  }));

  return (
    <FileDropZone onFiles={addFiles} disabled={disabled} showHint hintKey="common.dropOrPasteHint" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          {label &&<p className="text-sm font-medium">{label}</p>}
          {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
        </div>
        <label>
          <input
            type="file"
            className="hidden"
            multiple
            accept={UPLOAD_ACCEPT}
            disabled={disabled}
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1 cursor-pointer"
            asChild
            disabled={disabled}
          >
            <span>
              <Upload className="h-3 w-3" /> {uploadLabel}
            </span>
          </Button>
        </label>
      </div>
      <AttachmentList items={items} onRemove={removeAt} canRemove={!disabled} emptyLabel={emptyLabel} />
    </FileDropZone>
  );
}
