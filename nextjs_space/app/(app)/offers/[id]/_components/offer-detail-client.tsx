'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, Clock, MessageSquare, Paperclip, Pencil, PlayCircle, RotateCcw, Send, Trash2, X, XCircle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { MentionTextarea, type MentionOption } from '@/components/mention-textarea';
import { MentionText } from '@/components/mention-text';
import { AttachmentList } from '@/components/task-attachments';
import { UPLOAD_ACCEPT } from '@/lib/content-type';
import { filesFromPaste } from '@/components/file-drop-zone';
import { OfferStageBadge } from '@/components/offer-stage-badge';
import { OfferBuyerContacts, type OfferBuyerContact } from '@/components/offer-buyer-contacts';
import { OfferGeoInput } from '@/components/offer-geo-input';
import { OfferStageProgress } from '@/components/offer-stage-progress';
import { moveOfferStage, OfferRejectDialog, offerStageNeedsDialog } from '@/components/offer-stage-dialog';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/date-format';
import { formatRelativeTime } from '@/lib/offer-time';
import { describeFailedUploads, uploadFilesOnly } from '@/lib/upload-attachment-client';
import { formatOfferNumber, offerDisplayTitle } from '@/lib/offer-stages';

type Person = { id: string; name: string; login: string };
type Attachment = { id: string; fileName: string; contentType: string; url: string; uploadedById: string };
type Offer = {
  id: string;
  number: number;
  offerName: string;
  geo: string[];
  notes: string | null;
  stage: string;
  rejectReason: string | null;
  createdAt: string;
  updatedAt: string;
  stageChangedAt: string;
  buyer: OfferBuyerContact;
  manager: Person | null;
  attachments: Attachment[];
  comments: { id: string; text: string; createdAt: string; author: Person; attachments: Attachment[] }[];
  stageLogs: { id: string; fromStage: string | null; toStage: string; comment: string | null; createdAt: string; actor: Person | null }[];
  access: {
    canEdit: boolean;
    canChangeStage: boolean;
    canComment: boolean;
    canDelete: boolean;
    isManager: boolean;
  };
};

/** Soft section container with a small, quiet heading. */
function Panel({
  title,
  count,
  action,
  compact,
  children,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
  compact?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn('rounded-xl border border-border/60 bg-card', compact ? 'p-4' : 'p-5 sm:p-6')}>
      <header className={cn('flex items-center justify-between gap-2', compact ? 'mb-3' : 'mb-4')}>
        <h2 className="text-sm font-semibold tracking-tight text-foreground/90">
          {title}
          {count != null && count > 0 && <span className="ml-1.5 font-normal text-muted-foreground">{count}</span>}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function OfferDetailClient({ offerId, userId }: { offerId: string; userId: string }) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [managers, setManagers] = useState<Person[]>([]);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<{ offerName: string; geo: string[]; notes: string }>({ offerName: '', geo: [], notes: '' });
  const [saving, setSaving] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const fetchOffer = useCallback(async () => {
    const res = await fetch(`/api/offers/${offerId}`);
    if (res.status === 404 || res.status === 403) {
      setNotFound(true);
      return;
    }
    if (res.ok) setOffer(await res.json());
  }, [offerId]);

  useEffect(() => {
    void fetchOffer();
    fetch('/api/offers/people')
      .then((r) => r.json())
      .then((d) => setManagers(d?.managers ?? []))
      .catch(() => undefined);
  }, [fetchOffer]);

  useLiveRefresh(['offer'], () => void fetchOffer(), { taskId: offerId });

  const mentionUsers: MentionOption[] = useMemo(() => {
    const map = new Map<string, MentionOption>();
    for (const p of [...managers, ...(offer ? [offer.buyer] : []), ...(offer?.manager ? [offer.manager] : [])]) {
      if (p.id !== userId) map.set(p.id, p);
    }
    return [...map.values()];
  }, [managers, offer, userId]);

  if (notFound) {
    return (
      <Card>
        <CardContent className="p-10 text-center space-y-3">
          <p className="font-medium">{t('offers.notFound')}</p>
          <Button variant="outline" asChild>
            <Link href="/offers">{t('offers.backToList')}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!offer) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 rounded-xl" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  const a = offer.access;
  const isOwn = offer.buyer.id === userId;

  function startEdit() {
    if (!offer) return;
    setForm({ offerName: offer.offerName, geo: offer.geo, notes: offer.notes ?? '' });
    setEditing(true);
  }

  async function saveEdit() {
    setSaving(true);
    try {
      const res = await fetch(`/api/offers/${offerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error ?? t('common.serverError'));
        return;
      }
      toast.success(t('offers.saved'));
      setEditing(false);
      void fetchOffer();
    } finally {
      setSaving(false);
    }
  }

  async function assignManager(managerId: string) {
    const res = await fetch(`/api/offers/${offerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ managerId: managerId || null }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err?.error ?? t('common.serverError'));
    }
    void fetchOffer();
  }

  async function changeStage(toStage: string) {
    if (!offer || toStage === offer.stage) return;
    if (offerStageNeedsDialog(toStage)) {
      setRejecting(true);
      return;
    }
    setMoving(toStage);
    if (await moveOfferStage(offerId, { toStage }, t)) await fetchOffer();
    setMoving(null);
  }

  async function sendComment() {
    if (!comment.trim() && commentFiles.length === 0) return;
    setSending(true);
    try {
      const { uploaded, failed } = await uploadFilesOnly(commentFiles);
      if (failed.length) toast.error(describeFailedUploads(failed));
      const res = await fetch(`/api/offers/${offerId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: comment, attachments: uploaded }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error ?? t('common.serverError'));
        return;
      }
      setComment('');
      setCommentFiles([]);
      void fetchOffer();
    } finally {
      setSending(false);
    }
  }

  async function removeAttachment(att: Attachment) {
    const res = await fetch(`/api/offers/${offerId}/attachments?attachmentId=${att.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err?.error ?? t('common.serverError'));
    }
    void fetchOffer();
  }

  async function deleteOffer() {
    if (!confirm(t('offers.deleteConfirm'))) return;
    const res = await fetch(`/api/offers/${offerId}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success(t('offers.deleted'));
      router.push('/offers');
    } else {
      const err = await res.json().catch(() => ({}));
      toast.error(err?.error ?? t('common.serverError'));
    }
  }

  /** Next-step actions for the Affiliate Manager, primary first. */
  const actions: Array<{ stage: string; label: string; icon: React.ReactNode; variant: 'default' | 'outline' | 'ghost' }> =
    !a.canChangeStage
      ? []
      : offer.stage === 'NEW'
        ? [
            { stage: 'IN_PROGRESS', label: t('offers.action.take'), icon: <PlayCircle className="h-4 w-4" />, variant: 'default' },
            { stage: 'REJECTED', label: t('offers.action.reject'), icon: <XCircle className="h-4 w-4" />, variant: 'outline' },
          ]
        : offer.stage === 'IN_PROGRESS'
          ? [
              { stage: 'DONE', label: t('offers.action.done'), icon: <CheckCircle2 className="h-4 w-4" />, variant: 'default' },
              { stage: 'REJECTED', label: t('offers.action.reject'), icon: <XCircle className="h-4 w-4" />, variant: 'outline' },
              { stage: 'NEW', label: t('offers.action.backToNew'), icon: <RotateCcw className="h-4 w-4" />, variant: 'ghost' },
            ]
          : [{ stage: 'IN_PROGRESS', label: t('offers.action.reopen'), icon: <RotateCcw className="h-4 w-4" />, variant: 'outline' }];

  /** What the buyer should know right now. */
  const statusText =
    offer.stage === 'NEW'
      ? t('offers.status.NEW')
      : offer.stage === 'IN_PROGRESS'
        ? t('offers.status.IN_PROGRESS', { manager: offer.manager?.name ?? t('offers.affiliateManager') })
        : offer.stage === 'DONE'
          ? t('offers.status.DONE')
          : t('offers.status.REJECTED');

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link href="/offers" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> {t('offers.backToList')}
      </Link>

      {/* Header: what, who, where it is, what to do next */}
      <Card className="rounded-xl border-border/60 shadow-none">
        <CardContent className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded-md bg-muted px-1.5 py-0.5 font-semibold tabular-nums">{formatOfferNumber(offer.number)}</span>
                <OfferStageBadge stage={offer.stage} />
                {offer.stage !== 'DONE' && offer.stage !== 'REJECTED' && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {t('offers.onStageSince', { time: formatRelativeTime(offer.stageChangedAt, locale) })}
                  </span>
                )}
              </div>
              <h1 className="text-xl font-bold leading-tight break-words sm:text-2xl">{offerDisplayTitle(offer) || formatOfferNumber(offer.number)}</h1>
              <p className="text-sm text-muted-foreground">
                {isOwn ? t('offers.youRequested') : t('offers.requestedByName', { name: offer.buyer.name })} ·{' '}
                <span title={formatDateTime(offer.createdAt)}>{formatRelativeTime(offer.createdAt, locale)}</span>
              </p>
            </div>
            {actions.length > 0 && (
              <div className="flex flex-wrap gap-2 sm:justify-end">
                {actions.map((ac) => (
                  <Button
                    key={ac.stage}
                    variant={ac.variant}
                    className="gap-1.5"
                    loading={moving === ac.stage}
                    disabled={!!moving}
                    onClick={() => void changeStage(ac.stage)}
                  >
                    {ac.icon} {ac.label}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <OfferStageProgress stage={offer.stage} logs={offer.stageLogs} />

          {!a.isManager && (
            <div
              className="rounded-lg bg-muted/40 px-3 py-2.5 text-sm text-foreground/90"
            >
              {statusText}
            </div>
          )}
          {offer.stage === 'REJECTED' && offer.rejectReason && (
            <div className="rounded-lg border border-border px-3 py-2.5 text-sm">
              <p className="text-xs font-medium text-muted-foreground">{t('offers.rejectReasonLabel')}</p>
              <p className="whitespace-pre-wrap">{offer.rejectReason}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-5">
          {/* Request details */}
          <Panel
            title={t('offers.details')}
            action={
              a.canEdit && !editing ? (
                <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-muted-foreground hover:text-foreground" onClick={startEdit}>
                  <Pencil className="h-3.5 w-3.5" /> {t('common.edit')}
                </Button>
              ) : null
            }
          >
            {editing ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-name" className="text-xs text-muted-foreground">{t('offers.field.offerName')}</Label>
                  <Input id="edit-name" value={form.offerName} onChange={(e) => setForm({ ...form, offerName: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-notes" className="text-xs text-muted-foreground">{t('offers.field.notes')}</Label>
                  <Textarea id="edit-notes" rows={6} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-geo" className="text-xs text-muted-foreground">{t('offers.field.geo')}</Label>
                  <OfferGeoInput id="edit-geo" value={form.geo} onChange={(geo) => setForm({ ...form, geo })} showSuggestions={false} />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button size="sm" loading={saving} disabled={!form.offerName.trim() && !form.notes.trim()} onClick={() => void saveEdit()}>
                    {t('common.save')}
                  </Button>
                </div>
              </div>
            ) : (
              <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-[120px_minmax(0,1fr)]">
                <dt className="text-sm text-muted-foreground">{t('offers.field.notes')}</dt>
                <dd className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                  {offer.notes || <span className="text-muted-foreground">{t('offers.notSpecified')}</span>}
                </dd>
                <dt className="text-sm text-muted-foreground">{t('offers.field.geo')}</dt>
                <dd>
                  {offer.geo.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {offer.geo.map((g) => (
                        <span key={g} className="rounded bg-muted px-2 py-0.5 text-xs font-medium tracking-wide">
                          {g}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">{t('offers.notSpecified')}</span>
                  )}
                </dd>
                {offer.attachments.length > 0 && (
                  <>
                    <dt className="text-sm text-muted-foreground">{t('offers.files')}</dt>
                    <dd>
                      <AttachmentList
                        items={offer.attachments}
                        canRemove={a.canComment}
                        compact
                        onRemove={(i) => {
                          const att = offer.attachments[i];
                          if (att && (a.isManager || att.uploadedById === userId)) void removeAttachment(att);
                          else toast.error(t('offers.cannotRemoveFile'));
                        }}
                      />
                    </dd>
                  </>
                )}
              </dl>
            )}
          </Panel>

          {/* Conversation */}
          <Panel title={t('offers.comments')} count={offer.comments.length}>
            {offer.comments.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <MessageSquare className="h-5 w-5 text-muted-foreground/60" />
                <p className="max-w-sm text-sm text-muted-foreground">
                  {a.isManager ? t('offers.noCommentsManager') : t('offers.noCommentsBuyer')}
                </p>
              </div>
            ) : (
              <ul className="space-y-4">
                {offer.comments.map((c) => {
                  const mine = c.author.id === userId;
                  return (
                    <li key={c.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
                      <p className="mb-1 px-1 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground/80">{mine ? t('offers.you') : c.author.name}</span>
                        <span className="mx-1.5 opacity-50">·</span>
                        <span title={formatDateTime(c.createdAt)}>{formatRelativeTime(c.createdAt, locale)}</span>
                      </p>
                      <div
                        className={cn(
                          'max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed',
                          mine ? 'rounded-tr-md bg-primary/10 text-foreground' : 'rounded-tl-md bg-muted/70 text-foreground/90',
                        )}
                      >
                        {c.text.trim() && <MentionText text={c.text} className="whitespace-pre-wrap" />}
                        {c.attachments.length > 0 && (
                          <AttachmentList items={c.attachments} canRemove={false} compact className={c.text.trim() ? 'mt-2' : ''} />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {a.canComment && (
              <div
                className={cn(
                  'mt-5 rounded-xl border border-border/70 bg-background/60 transition-colors',
                  'focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15',
                )}
                onPaste={(e) => {
                  const pasted = filesFromPaste(e);
                  if (pasted.length === 0) return;
                  e.preventDefault();
                  setCommentFiles((prev) => [...prev, ...pasted]);
                }}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
                }}
                onDrop={(e) => {
                  const dropped = Array.from(e.dataTransfer.files ?? []);
                  if (dropped.length === 0) return;
                  e.preventDefault();
                  setCommentFiles((prev) => [...prev, ...dropped]);
                }}
              >
                <MentionTextarea
                  value={comment}
                  onChange={setComment}
                  users={mentionUsers}
                  rows={2}
                  placeholder={t('offers.commentPlaceholder')}
                  className="min-h-[72px] resize-none border-0 bg-transparent px-4 pt-3 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      void sendComment();
                    }
                  }}
                />
                {commentFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 px-3 pb-2">
                    {commentFiles.map((f, i) => (
                      <span key={`${f.name}-${i}`} className="inline-flex max-w-[220px] items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                        <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />
                        <span className="truncate">{f.name}</span>
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                          onClick={() => setCommentFiles((prev) => prev.filter((_, j) => j !== i))}
                          aria-label={t('offers.removeFile', { name: f.name })}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-2 border-t border-border/50 px-2 py-1.5">
                  <label className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" title={t('offers.attachFile')}>
                    <Paperclip className="h-4 w-4" />
                    <span className="sr-only">{t('offers.attachFile')}</span>
                    <input
                      type="file"
                      multiple
                      accept={UPLOAD_ACCEPT}
                      className="hidden"
                      disabled={sending}
                      onChange={(e) => {
                        const picked = Array.from(e.target.files ?? []);
                        if (picked.length) setCommentFiles((prev) => [...prev, ...picked]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <span className="hidden text-xs text-muted-foreground/80 sm:inline">{t('offers.composerHint')}</span>
                  <Button
                    size="sm"
                    className="ml-auto h-8 gap-1.5"
                    loading={sending}
                    disabled={!comment.trim() && commentFiles.length === 0}
                    onClick={() => void sendComment()}
                  >
                    <Send className="h-3.5 w-3.5" /> {t('offers.sendComment')}
                  </Button>
                </div>
              </div>
            )}
          </Panel>
        </div>

        <aside className="space-y-5">
          {a.isManager && (
            <Panel title={t('offers.requestedBy')} compact>
              <OfferBuyerContacts buyer={offer.buyer} />
            </Panel>
          )}

          <Panel title={t('offers.field.manager')} compact>
            {a.isManager ? (
              <div className="space-y-2">
                <select
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                  value={offer.manager?.id ?? ''}
                  onChange={(e) => void assignManager(e.target.value)}
                >
                  <option value="">{t('offers.unassigned')}</option>
                  {offer.manager && !managers.some((m) => m.id === offer.manager?.id) && (
                    <option value={offer.manager.id}>{offer.manager.name}</option>
                  )}
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {offer.manager?.id !== userId && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() => void assignManager(userId)}
                  >
                    {t('offers.assignToMe')}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-sm">{offer.manager?.name ?? <span className="text-muted-foreground">{t('offers.notAssignedYet')}</span>}</p>
            )}
          </Panel>

          <Panel title={t('offers.history')} compact>
            <ol className="space-y-0">
              {[...offer.stageLogs].reverse().map((l, i, arr) => (
                <li key={l.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < arr.length - 1 && <span aria-hidden className="absolute left-[3.5px] top-3 h-full w-px bg-border" />}
                  <span
                    aria-hidden
                    className={cn('relative mt-1.5 h-2 w-2 shrink-0 rounded-full', i === 0 ? 'bg-primary' : 'bg-muted-foreground/35')}
                  />
                  <div className="min-w-0 text-xs">
                    <p className={cn(i === 0 ? 'font-medium text-foreground' : 'text-foreground/80')}>
                      {l.fromStage ? t('offers.historyMoved', { stage: t(`offers.stage.${l.toStage}`) }) : t('offers.historyCreated')}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      {l.actor?.name ?? 'TaskFlow'} · <span title={formatDateTime(l.createdAt)}>{formatRelativeTime(l.createdAt, locale)}</span>
                    </p>
                    {l.comment && <p className="mt-1.5 whitespace-pre-wrap border-l-2 border-border pl-2 text-foreground/80">{l.comment}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Panel>

          {a.canDelete && (
            <button
              type="button"
              className="flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              onClick={() => void deleteOffer()}
            >
              <Trash2 className="h-3.5 w-3.5" /> {t('offers.delete')}
            </button>
          )}
        </aside>
      </div>

      {rejecting && (
        <OfferRejectDialog
          offerId={offerId}
          offerName={offerDisplayTitle(offer)}
          onClose={() => setRejecting(false)}
          onDone={() => {
            setRejecting(false);
            void fetchOffer();
          }}
        />
      )}
    </div>
  );
}
