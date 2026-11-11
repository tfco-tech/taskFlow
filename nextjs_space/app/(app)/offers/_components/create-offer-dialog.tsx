'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TaskFileUploadField } from '@/components/task-attachments';
import { filesFromPaste } from '@/components/file-drop-zone';
import { OfferStageBadge } from '@/components/offer-stage-badge';
import { useTranslation } from '@/context/locale-context';
import { describeFailedUploads, uploadFilesOnly, type UploadedFile } from '@/lib/upload-attachment-client';
import { formatOfferNumber } from '@/lib/offer-stages';
import { OfferGeoInput } from '@/components/offer-geo-input';

type Person = { id: string; name: string; login: string };
type Duplicate = { id: string; number: number; offerName: string; geo: string[]; stage: string; buyer: { name: string } | null };

/** Minimal request: offer name, GEO, optional comment and files. */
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
  const [offerName, setOfferName] = useState('');
  const [geo, setGeo] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [buyerId, setBuyerId] = useState(currentUserId);
  const [buyers, setBuyers] = useState<Person[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [duplicates, setDuplicates] = useState<Duplicate[] | null>(null);
  const [loading, setLoading] = useState(false);
  // Files already uploaded for this exact selection (a duplicate warning must not upload them twice).
  const uploadedRef = useRef<{ files: File[]; uploaded: UploadedFile[] } | null>(null);

  useEffect(() => {
    if (!isManager) return;
    fetch('/api/offers/people')
      .then((r) => r.json())
      .then((d) => setBuyers(Array.isArray(d?.buyers) ? d.buyers : []))
      .catch(() => undefined);
  }, [isManager]);

  async function submit(force: boolean) {
    if (!offerName.trim()) return;
    setLoading(true);
    try {
      let uploaded: UploadedFile[];
      if (uploadedRef.current?.files === files) {
        uploaded = uploadedRef.current.uploaded;
      } else {
        const res = await uploadFilesOnly(files);
        if (res.failed.length) toast.error(describeFailedUploads(res.failed));
        uploaded = res.uploaded;
        uploadedRef.current = { files, uploaded };
      }
      const res = await fetch('/api/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerName,
          geo,
          notes,
          attachments: uploaded,
          force,
          ...(isManager && buyerId ? { buyerId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data?.error === 'duplicate') {
        setDuplicates(data.duplicates ?? []);
        return;
      }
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
            void submit(false);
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
              <Label htmlFor="offer-name">{t('offers.field.offerName')} *</Label>
              <Input
                id="offer-name"
                value={offerName}
                onChange={(e) => {
                  setOfferName(e.target.value);
                  setDuplicates(null);
                }}
                placeholder={t('offers.placeholder.offerName')}
                required
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="offer-geo">{t('offers.field.geo')}</Label>
              <OfferGeoInput
                id="offer-geo"
                value={geo}
                onChange={(g) => {
                  setGeo(g);
                  setDuplicates(null);
                }}
              />
            </div>
            {isManager && buyers.length > 0 && (
              <div className="space-y-2">
                <Label>{t('offers.field.buyer')}</Label>
                <select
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
            <div className="space-y-2">
              <Label htmlFor="offer-notes">
                {t('offers.field.notes')} <span className="font-normal text-muted-foreground">· {t('offers.optional')}</span>
              </Label>
              <Textarea
                id="offer-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder={t('offers.placeholder.notes')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
                }}
              />
            </div>
            <TaskFileUploadField
              files={files}
              onChange={setFiles}
              disabled={loading}
              label={t('tasks.create.attachmentsLabel')}
              hint={t('offers.attachmentsHint')}
              uploadLabel={t('common.upload')}
              emptyLabel={t('tasks.create.noAttachmentsYet')}
            />

            {duplicates && (
              <div className="space-y-2 rounded-lg border border-status-problem/40 bg-status-problem/5 p-3 text-sm">
                <p className="font-medium">{t('offers.duplicateTitle')}</p>
                <ul className="space-y-1">
                  {duplicates.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center gap-2">
                      <Link href={`/offers/${d.id}`} className="text-primary hover:underline" target="_blank">
                        {formatOfferNumber(d.number)} {d.offerName}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {d.geo.join(', ')} · {d.buyer?.name}
                      </span>
                      <OfferStageBadge stage={d.stage} />
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">{t('offers.duplicateHint')}</p>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-background px-6 py-4">
            <span className="mr-auto hidden text-xs text-muted-foreground sm:inline">{t('offers.submitShortcut')}</span>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            {duplicates ? (
              <Button type="button" loading={loading} onClick={() => void submit(true)}>
                {t('offers.createAnyway')}
              </Button>
            ) : (
              <Button type="submit" loading={loading} disabled={!offerName.trim()}>
                {t('offers.submit')}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
