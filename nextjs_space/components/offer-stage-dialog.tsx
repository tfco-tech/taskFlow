'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useTranslation } from '@/context/locale-context';

/** Only a rejection asks for extra input (an optional reason the buyer will see). */
export function offerStageNeedsDialog(stage: string): boolean {
  return stage === 'REJECTED';
}

/** POST /api/offers/[id]/stage; returns true on success (errors are toasted). */
export async function moveOfferStage(
  id: string,
  body: { toStage: string; rejectReason?: string },
  t: (k: string) => string,
): Promise<boolean> {
  try {
    const res = await fetch(`/api/offers/${id}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err?.error ?? t('common.serverError'));
      return false;
    }
    toast.success(t('offers.stageChanged'));
    return true;
  } catch {
    toast.error(t('common.serverError'));
    return false;
  }
}

export function OfferRejectDialog({
  offerId,
  offerName,
  onClose,
  onDone,
}: {
  offerId: string;
  /** Shown in the dialog so the manager knows which card is being rejected. */
  offerName?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const ok = await moveOfferStage(offerId, { toStage: 'REJECTED', rejectReason: reason }, t);
    setSaving(false);
    if (ok) onDone();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('offers.rejectTitle')}</DialogTitle>
          {offerName && <p className="text-sm text-muted-foreground break-words">{offerName}</p>}
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label>{t('offers.rejectReasonLabel')}</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder={t('offers.rejectReasonPlaceholder')}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
              }}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="destructive" loading={saving}>
              {t('offers.rejectConfirm')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
