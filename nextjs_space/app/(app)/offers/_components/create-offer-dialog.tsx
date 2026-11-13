'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TaskFileUploadField } from '@/components/task-attachments';
import { filesFromPaste } from '@/components/file-drop-zone';
import { OfferGeoInput } from '@/components/offer-geo-input';
import { useTranslation } from '@/context/locale-context';
import { describeFailedUploads, uploadFilesOnly } from '@/lib/upload-attachment-client';

type Person = { id: string; name: string; login: string };

/** A request is a title (optional) and a description; GEO and files are extras. Requests are not unique. */
export function CreateOfferDialog({
  isManager,
  currentUserId,
  onClose,
  onCreated,
}: {
  isManager: boolean;
  currentUserId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [geo, setGeo] = useState<string[]>([]);
  const [buyerId, setBuyerId] = useState(currentUserId);
  const [buyers, setBuyers] = useState<Person[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [emptyError, setEmptyError] = useState(false);

  useEffect(() => {
    if (!isManager) return;
    fetch('/api/offers/people')
      .then((r) => r.json())
      .then((d) => setBuyers(Array.isArray(d?.buyers) ? d.buyers : []))
      .catch(() => undefined);
  }, [isManager]);

  async function submit() {
    if (!title.trim() && !description.trim()) {
      setEmptyError(true);
      return;
    }
    setLoading(true);
    try {
      const { uploaded, failed } = await uploadFilesOnly(files);
      if (failed.length) toast.error(describeFailedUploads(failed));
      const res = await fetch('/api/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerName: title,
          notes: description,
          geo,
          attachments: uploaded,
          ...(isManager && buyerId ? { buyerId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error ?? t('common.serverError'));
        return;
      }
      toast.success(t('offers.created'));
      onCreated();
    } catch {
      toast.error(t('common.serverError'));
    } finally {
      setLoading(false);
    }
  }

  const submitOnCtrlEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden p-0 sm:max-h-[calc(100dvh-2rem)]">
        <DialogHeader className="shrink-0 space-y-1.5 border-b border-border px-6 py-4 pr-12 text-left">
          <DialogTitle>{t('offers.createTitle')}</DialogTitle>
          <p className="text-sm text-muted-foreground">{t('offers.createSubtitle')}</p>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          onPaste={(e) => {
            const pasted = filesFromPaste(e);
            if (pasted.length === 0) return;
            e.preventDefault();
            setFiles((prev) => [...prev, ...pasted]);
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-4 [-webkit-overflow-scrolling:touch]">
            <div className="space-y-2">
              <Label htmlFor="offer-title">{t('offers.field.offerName')}</Label>
              <Input
                id="offer-title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setEmptyError(false);
                }}
                onKeyDown={submitOnCtrlEnter}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="offer-description">{t('offers.field.notes')}</Label>
              <Textarea
                id="offer-description"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setEmptyError(false);
                }}
                rows={6}
                onKeyDown={submitOnCtrlEnter}
                aria-invalid={emptyError || undefined}
              />
              {emptyError && <p className="text-xs text-destructive">{t('offers.emptyRequestError')}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="offer-geo">{t('offers.field.geo')}</Label>
              <OfferGeoInput id="offer-geo" value={geo} onChange={setGeo} />
            </div>
            {isManager && buyers.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="offer-buyer">{t('offers.field.buyer')}</Label>
                <select
                  id="offer-buyer"
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                  value={buyerId}
                  onChange={(e) => setBuyerId(e.target.value)}
                >
                  <option value={currentUserId}>{t('offers.buyerMe')}</option>
                  {buyers
                    .filter((b) => b.id !== currentUserId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <TaskFileUploadField
              files={files}
              onChange={setFiles}
              disabled={loading}
              label={t('tasks.create.attachmentsLabel')}
              hint={t('offers.attachmentsHint')}
              uploadLabel={t('common.upload')}
              emptyLabel={t('tasks.create.noAttachmentsYet')}
            />
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-background px-6 py-4">
            <span className="mr-auto hidden text-xs text-muted-foreground sm:inline">{t('offers.submitShortcut')}</span>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={loading}>
              {t('offers.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
