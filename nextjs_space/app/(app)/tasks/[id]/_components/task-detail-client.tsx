'use client';

import { useEffect, useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FadeIn } from '@/components/ui/animate';
import { AttachmentList } from '@/components/task-attachments';
import { FileDropZone } from '@/components/file-drop-zone';
import { MentionText } from '@/components/mention-text';
import { MentionTextarea } from '@/components/mention-textarea';
import {
  describeFailedUploads,
  uploadFilesOnly,
  uploadTaskAttachments,
  type FailedUpload,
} from '@/lib/upload-attachment-client';
import { UPLOAD_ACCEPT } from '@/lib/content-type';
import {
  ArrowLeft, MessageSquare, Paperclip, ListTree, Plus, Upload, Trash2,
  Calendar, Clock, User as UserIcon, Building2, Pencil, Check, X,
} from 'lucide-react';
import { STATUS_COLORS } from '@/lib/constants';
import { PriorityBadge } from '@/components/priority-badge';
import { STATUS_KEYS, PRIORITY_KEYS } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CreateTaskDialog } from '../../_components/create-task-dialog';
import { DeadlineDate } from '@/components/deadline-date';
import { isTaskOverdue } from '@/lib/date-format';
import { DeadlineInput, deadlineApiToInputValue, parseDeadlineInput } from '@/components/deadline-input';
import { formatDateTime } from '@/lib/date-format';
import { SafeDate } from '@/components/safe-format';
import { HelpTip } from '@/components/ui/help-tip';
import { useTranslation } from '@/context/locale-context';
import { toast } from 'sonner';
import { hasAdminAccess } from '@/lib/admin-access';
import { userCanMultiAssign } from '@/lib/task-assignees';
import { AssigneePicker, resolveTaskAssignees } from '@/components/assignee-picker';
import { useLiveRefresh } from '@/context/live-updates-context';
import { formatTaskNumber } from '@/lib/task-ref';

interface Props {
  taskId: string;
  user: {
    id: string;
    role: string;
    departmentId: string | null;
    isSuperAdmin?: boolean;
    canMultiAssign?: boolean;
  };
}

export function TaskDetailClient({ taskId, user }: Props) {
  const { t, statusLabels } = useTranslation();
  const [task, setTask] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [comment, setComment] = useState('');
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [sendingComment, setSendingComment] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [showSubtaskDialog, setShowSubtaskDialog] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [deptUsers, setDeptUsers] = useState<any[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPriority, setEditPriority] = useState('MEDIUM');
  const [editDeadline, setEditDeadline] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();

  const fetchTask = useCallback(() => {
    fetch(`/api/tasks/${taskId}`)
      .then(async (r) => {
        if (!r.ok) {
          setTask(null);
          return null;
        }
        return r.json();
      })
      .then(data => {
        if (data) {
          setTask(data);
          setEditTitle(data?.title ?? '');
          setEditDescription(data?.description ?? '');
          setEditPriority(data?.priority ?? 'MEDIUM');
          setEditDeadline(deadlineApiToInputValue(data?.deadline));
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [taskId]);

  const fetchAttachments = useCallback(() => {
    fetch(`/api/tasks/${taskId}/attachments`)
      .then(r => r.json())
      .then(data => setAttachments(Array.isArray(data) ? data : []))
      .catch(console.error);
  }, [taskId]);

  useEffect(() => { fetchTask(); fetchAttachments(); }, [fetchTask, fetchAttachments]);

  useLiveRefresh(['task', 'tasks'], () => {
    fetchTask();
    fetchAttachments();
  }, { taskId });

  useEffect(() => {
    fetch('/api/users').then(r => r.json()).then(d => setDeptUsers(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  async function saveTaskDetails() {
    if (!editTitle?.trim()) {
      toast.error(t('tasks.create.titleLabel'));
      return;
    }
    let parsedDeadline: Date | null = null;
    if (editDeadline.trim()) {
      parsedDeadline = parseDeadlineInput(editDeadline);
      if (!parsedDeadline) {
        toast.error(t('common.invalidDeadline'));
        return;
      }
    }
    setSavingTask(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription || null,
          priority: editPriority,
          deadline: parsedDeadline?.toISOString() ?? null,
        }),
      });
      if (res.ok) {
        toast.success(t('taskDetail.taskUpdated'));
        fetchTask();
      } else {
        const d = await res.json();
        toast.error(d?.error ?? t('common.error'));
      }
    } catch {
      toast.error(t('common.error'));
    } finally {
      setSavingTask(false);
    }
  }

  async function deleteTask() {
    if (!window.confirm(t('taskDetail.deleteConfirm'))) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success(t('taskDetail.taskDeleted'));
        router.push('/tasks');
      } else {
        const d = await res.json();
        toast.error(d?.error ?? t('common.error'));
      }
    } catch {
      toast.error(t('common.error'));
    } finally {
      setDeleting(false);
    }
  }

  async function assignExecutors(ids: string[]) {
    setAssigning(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assigneeIds: ids }),
      });
      if (res.ok) {
        toast.success(t('taskDetail.assigneeUpdated'));
        fetchTask();
      } else {
        const d = await res.json();
        toast.error(d?.error ?? t('common.error'));
      }
    } catch {
      toast.error(t('common.error'));
    } finally {
      setAssigning(false);
    }
  }

  async function claimToMyDepartment() {
    setClaiming(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimDepartment: true }),
      });
      if (res.ok) {
        toast.success(t('taskDetail.claimed'));
        fetchTask();
      } else {
        const d = await res.json();
        toast.error(d?.error ?? t('common.error'));
        if (res.status === 409) fetchTask();
      }
    } catch {
      toast.error(t('common.error'));
    } finally {
      setClaiming(false);
    }
  }

  async function saveEditedComment() {
    if (!editingId || !editingText?.trim()) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/comments/${editingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: editingText }),
      });
      if (res.ok) { setEditingId(null); setEditingText(''); fetchTask(); toast.success(t('taskDetail.commentUpdated')); }
      else { const d = await res.json(); toast.error(d?.error ?? t('common.error')); }
    } catch { toast.error(t('common.error')); } finally { setSavingEdit(false); }
  }

  async function deleteComment(commentId: string) {
    try {
      const res = await fetch(`/api/comments/${commentId}`, { method: 'DELETE' });
      if (res.ok) { fetchTask(); toast.success(t('taskDetail.commentDeleted')); }
      else { const d = await res.json(); toast.error(d?.error ?? t('common.error')); }
    } catch { toast.error(t('common.error')); }
  }

  async function changeStatus(status: string) {
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) { toast.success(t('taskDetail.statusUpdated')); fetchTask(); }
    } catch { toast.error(t('common.error')); }
  }

  function reportFailedUploads(failed: FailedUpload[], total: number) {
    toast.error(
      t('taskDetail.uploadPartialFailed', {
        failed: failed.length,
        total,
        details: describeFailedUploads(failed),
      }),
    );
  }

  async function addComment() {
    if (!comment?.trim() && commentFiles.length === 0) return;
    setSendingComment(true);
    try {
      const { uploaded, failed } = await uploadFilesOnly(commentFiles);
      if (failed.length > 0 && uploaded.length === 0) {
        // Nothing to attach: keep the text and files so the user can retry.
        reportFailedUploads(failed, commentFiles.length);
        return;
      }
      const res = await fetch(`/api/tasks/${taskId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: comment.trim() || (uploaded.length ? ' ' : ''),
          attachments: uploaded,
        }),
      });
      if (res.ok) {
        setComment('');
        // Failed files stay selected so they can be retried in a follow-up comment.
        setCommentFiles(failed.map((f) => f.file));
        fetchTask();
        toast.success(t('taskDetail.commentAdded'));
        if (failed.length > 0) reportFailedUploads(failed, commentFiles.length);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error ?? t('common.error'));
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : t('common.error'));
    } finally {
      setSendingComment(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target?.files ?? []);
    e.target.value = '';
    await uploadAttachments(files);
  }

  async function uploadAttachments(files: File[]) {
    if (files.length === 0) return;
    setUploading(true);
    try {
      const { uploadedCount, failed } = await uploadTaskAttachments(taskId, files);
      if (uploadedCount > 0) fetchAttachments();
      if (failed.length > 0) reportFailedUploads(failed, files.length);
      else toast.success(t('taskDetail.fileUploaded'));
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : t('taskDetail.uploadFailed'));
    } finally { setUploading(false); }
  }

  async function deleteAttachment(id: string) {
    try {
      await fetch(`/api/attachments/${id}`, { method: 'DELETE' });
      toast.success(t('taskDetail.fileDeleted'));
      fetchAttachments();
    } catch { toast.error(t('common.error')); }
  }

  if (loading) return (
    <div className="space-y-4" aria-busy="true" aria-label={t('common.loading')}>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-32 rounded-lg bg-muted animate-skeleton-pulse" />
      ))}
    </div>
  );
  if (!task) return <div className="text-center text-muted-foreground p-8">{t('taskDetail.notFound')}</div>;

  const isAdmin = hasAdminAccess(user);
  const canMulti = userCanMultiAssign(user);
  const taskAssignees = resolveTaskAssignees(task);
  const isCreator = task?.creator?.id === user?.id;
  const isAssignee = taskAssignees.some((a) => a.id === user?.id);
  const canCreateSubtask =
    isAdmin ||
    user?.role === 'HEAD' ||
    (user?.role === 'EMPLOYEE' && isCreator);
  const canManage =
    isAdmin ||
    (user?.role === 'HEAD' && !!task?.department?.id && user?.departmentId === task?.department?.id) ||
    (user?.role === 'HEAD' && !!task?.originDepartment?.id && user?.departmentId === task?.originDepartment?.id);
  const canChangeStatus = canManage || isAssignee || isCreator;
  const canEdit = canManage || isCreator;
  const canUpload = canManage || isAssignee || isCreator;
  const canDelete = canManage || isCreator;
  const canAssign =
    isAdmin ||
    (user?.role === 'HEAD' && !!task?.department?.id && user?.departmentId === task?.department?.id) ||
    (isCreator && canMulti);
  const isUnclaimedPool = !task?.department && !task?.assignee && taskAssignees.length === 0;
  const canClaim =
    user?.role === 'HEAD' && !!user?.departmentId && isUnclaimedPool;
  const assignableUsers = (deptUsers ?? []).filter((u: any) =>
    isAdmin
      ? (task?.department?.id ? u?.departmentId === task?.department?.id : true)
      : u?.departmentId === user?.departmentId,
  );

  return (
    <div className="space-y-5">
      <FadeIn>
        <div className="flex items-start gap-2.5">
          <Button variant="ghost" size="icon-sm" className="mt-0.5 shrink-0" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1 min-w-0">
            {task?.number != null && (
              <p className="text-xs font-semibold tabular-nums text-primary mb-1">
                {formatTaskNumber(task.number)}
              </p>
            )}
            <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight leading-snug">
              {task?.title ?? ''}
            </h1>
            {task?.parent && (
              <Link
                href={`/tasks/${task.parent?.id}`}
                className="mt-1 inline-block text-xs text-primary hover:underline"
              >
                {task.parent?.number != null
                  ? `${formatTaskNumber(task.parent.number)} · ${t('taskDetail.parentTask')}`
                  : t('taskDetail.parentTask')}
              </Link>
            )}
          </div>
          {canDelete && (
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={deleteTask}
              loading={deleting}
            >
              <Trash2 className="h-3.5 w-3.5" /> {t('common.delete')}
            </Button>
          )}
        </div>
      </FadeIn>

      {isCreator && !canManage && (
        <FadeIn delay={0.05}>
          <div className="rounded-md border border-primary/25 bg-primary/8 px-3 py-2 text-xs text-muted-foreground leading-relaxed">
            {t('taskDetail.creatorTrackingNote')}
          </div>
        </FadeIn>
      )}

      {canClaim && (
        <FadeIn delay={0.05}>
          <div className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground leading-relaxed">{t('taskDetail.claimHint')}</p>
            <Button onClick={claimToMyDepartment} loading={claiming} size="sm" className="shrink-0 gap-1.5">
              <Building2 className="h-3.5 w-3.5" />
              {t('taskDetail.claimButton')}
            </Button>
          </div>
        </FadeIn>
      )}

      {isUnclaimedPool && !canClaim && (
        <FadeIn delay={0.05}>
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground leading-relaxed">
            {t('taskDetail.waitingClaimNote')}
          </div>
        </FadeIn>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          <FadeIn delay={0.1}>
            <Card>
              <CardContent className="p-4 sm:p-5">
                <p className="text-[13px] leading-relaxed text-foreground/90">
                  {task?.description ? (
                    <MentionText text={task.description} />
                  ) : (
                    <span className="text-muted-foreground italic">{t('taskDetail.noDescription')}</span>
                  )}
                </p>
              </CardContent>
            </Card>
          </FadeIn>

          <FadeIn delay={0.15}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 p-3.5 sm:px-4">
                <CardTitle className="flex items-center gap-1.5 !text-xs font-semibold tracking-tight leading-none">
                  <ListTree className="h-3 w-3 text-primary shrink-0" />
                  <span>{t('taskDetail.subtasks', { count: task?.subtasks?.length ?? 0 })}</span>
                  <HelpTip text={t('taskDetail.subtasksTip')} />
                </CardTitle>
                {canCreateSubtask && (
                  <Button size="xs" variant="outline" onClick={() => setShowSubtaskDialog(true)} className="gap-1 shrink-0">
                    <Plus className="h-3 w-3" /> {t('common.add')}
                  </Button>
                )}
              </CardHeader>
              <CardContent className="p-3 pt-0 sm:px-4 sm:pb-4">
                {(task?.subtasks?.length ?? 0) === 0 ? (
                  <p className="text-[11px] text-muted-foreground py-1">{t('taskDetail.noSubtasks')}</p>
                ) : (
                  <ul className="divide-y divide-border rounded-md border border-border overflow-hidden">
                    {(task?.subtasks ?? []).map((st: any) => (
                      <li key={st?.id}>
                        <Link
                          href={`/tasks/${st?.id}`}
                          className="flex items-center gap-2.5 px-3 py-2 hover:bg-accent/40 transition-colors"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-1.5 min-w-0">
                              {st?.number != null && (
                                <span className="shrink-0 text-[10px] font-semibold tabular-nums text-primary">
                                  {formatTaskNumber(st.number)}
                                </span>
                              )}
                              <span className="truncate text-xs font-medium leading-snug">
                                {st?.title ?? ''}
                              </span>
                            </span>
                            {st?.assignee && (
                              <span className="mt-0.5 block text-[10px] text-muted-foreground truncate">
                                {st.assignee.name}
                              </span>
                            )}
                          </span>
                          <span
                            className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full"
                            style={{
                              backgroundColor: STATUS_COLORS[st?.status ?? '']?.bg,
                              color: STATUS_COLORS[st?.status ?? '']?.text,
                            }}
                          >
                            {statusLabels[st?.status ?? ''] ?? ''}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </FadeIn>

          <FadeIn delay={0.2}>
            <Card>
              <CardHeader className="p-3.5 sm:px-4 space-y-0">
                <CardTitle className="flex items-center gap-1.5 !text-xs font-semibold tracking-tight leading-none">
                  <MessageSquare className="h-3 w-3 text-primary shrink-0" />
                  <span>{t('taskDetail.discussion', { count: task?.comments?.length ?? 0 })}</span>
                  <HelpTip text={t('taskDetail.discussionTip')} />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-3 pt-0 sm:px-4 sm:pb-4">
                {(task?.comments?.length ?? 0) === 0 && (
                  <p className="text-[11px] text-muted-foreground">{t('taskDetail.noComments')}</p>
                )}
                <div className="space-y-2.5">
                  {(task?.comments ?? []).map((c: any) => {
                    const isMine = c?.author?.id === user?.id;
                    const canDelete = isMine || isAdmin || user?.role === 'HEAD';
                    const initials = (c?.author?.name ?? '?')
                      .trim()
                      .split(/\s+/)
                      .map((p: string) => p[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase();
                    const isEditing = editingId === c?.id;
                    return (
                      <div key={c?.id} className="flex gap-2">
                        <div className="h-6 w-6 shrink-0 rounded-full bg-primary/15 text-primary flex items-center justify-center text-[9px] font-semibold">
                          {initials}
                        </div>
                        <div
                          className={cn(
                            'min-w-0 flex-1 rounded-md px-2 py-1.5',
                            isMine ? 'bg-primary/8' : 'bg-muted/40',
                          )}
                        >
                          <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
                            <span className="truncate text-[11px] font-semibold">
                              {c?.author?.name ?? ''}
                              {isMine && (
                                <span className="font-normal text-muted-foreground">
                                  {' '}
                                  ({t('common.you')})
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                              <SafeDate
                                date={c?.createdAt}
                                options={{ dateStyle: 'short', timeStyle: 'short' }}
                              />
                            </span>
                            {c?.updatedAt &&
                              c?.createdAt &&
                              new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime() > 1000 && (
                                <span className="shrink-0 text-[10px] text-muted-foreground italic">
                                  · {t('common.edited')}
                                </span>
                              )}
                            <div className="ml-auto flex items-center gap-0.5 shrink-0">
                              {isMine && !isEditing && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(c?.id);
                                    setEditingText(c?.text ?? '');
                                  }}
                                  className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
                                  title={t('common.edit')}
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              )}
                              {canDelete && !isEditing && (
                                <button
                                  type="button"
                                  onClick={() => deleteComment(c?.id)}
                                  className="text-muted-foreground hover:text-destructive p-0.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  aria-label={t('common.delete')}
                                  title={t('common.delete')}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          {isEditing ? (
                            <div className="space-y-1.5">
                              <MentionTextarea
                                value={editingText}
                                onChange={setEditingText}
                                users={deptUsers}
                                rows={2}
                                className="w-full text-xs"
                              />
                              <div className="flex gap-1.5">
                                <Button
                                  size="xs"
                                  onClick={saveEditedComment}
                                  loading={savingEdit}
                                  disabled={!editingText?.trim()}
                                  className="gap-1"
                                >
                                  <Check className="h-3 w-3" /> {t('common.save')}
                                </Button>
                                <Button
                                  size="xs"
                                  variant="outline"
                                  onClick={() => {
                                    setEditingId(null);
                                    setEditingText('');
                                  }}
                                  className="gap-1"
                                >
                                  <X className="h-3 w-3" /> {t('common.cancel')}
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <p className="text-xs leading-relaxed text-foreground/90">
                                <MentionText text={c?.text ?? ''} />
                              </p>
                              {(c?.attachments?.length ?? 0) > 0 && (
                                <AttachmentList
                                  compact
                                  items={(c.attachments ?? []).map((a: any) => ({
                                    id: a.id,
                                    fileName: a.fileName,
                                    contentType: a.contentType,
                                    url: a.url,
                                  }))}
                                  canRemove={false}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <FileDropZone
                  onFiles={(files) => setCommentFiles((prev) => [...prev, ...files])}
                  disabled={sendingComment}
                  showHint
                  acceptPaste
                  hintKey="common.dropOrPasteHint"
                  className="space-y-2 border-t border-border pt-3"
                >
                  <MentionTextarea
                    placeholder={t('taskDetail.commentPlaceholder')}
                    value={comment}
                    onChange={setComment}
                    users={deptUsers}
                    rows={2}
                    className="w-full text-xs min-h-[2.5rem]"
                  />
                  {(commentFiles.length > 0) && (
                    <AttachmentList
                      compact
                      items={commentFiles.map((f) => ({
                        fileName: f.name,
                        contentType: f.type,
                      }))}
                      onRemove={(index) =>
                        setCommentFiles((prev) => prev.filter((_, i) => i !== index))
                      }
                      canRemove={!sendingComment}
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <label>
                      <input
                        type="file"
                        className="hidden"
                        multiple
                        accept={UPLOAD_ACCEPT}
                        disabled={sendingComment}
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            setCommentFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                          }
                          e.target.value = '';
                        }}
                      />
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="gap-1 cursor-pointer"
                        asChild
                        disabled={sendingComment}
                      >
                        <span>
                          <Paperclip className="h-3 w-3" /> {t('taskDetail.attachToComment')}
                        </span>
                      </Button>
                    </label>
                    <Button
                      onClick={addComment}
                      loading={sendingComment}
                      disabled={!comment?.trim() && commentFiles.length === 0}
                      size="sm"
                      className="ml-auto"
                    >
                      {t('common.send')}
                    </Button>
                  </div>
                </FileDropZone>
              </CardContent>
            </Card>
          </FadeIn>

          <FadeIn delay={0.25}>
            <FileDropZone onFiles={uploadAttachments} disabled={uploading || !canUpload}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 p-3.5 sm:px-4">
                <CardTitle className="flex items-center gap-1.5 !text-xs font-semibold tracking-tight leading-none">
                  <Paperclip className="h-3 w-3 text-primary shrink-0" />
                  <span>{t('taskDetail.attachments', { count: attachments?.length ?? 0 })}</span>
                  <HelpTip text={t('taskDetail.attachmentsTip')} />
                </CardTitle>
                <label>
                  <input
                    type="file"
                    className="hidden"
                    multiple
                    accept={UPLOAD_ACCEPT}
                    onChange={handleFileUpload}
                    disabled={uploading || !canUpload}
                  />
                  <Button size="xs" variant="outline" className="gap-1 cursor-pointer" asChild disabled={!canUpload}>
                    <span>
                      <Upload className="h-3 w-3" />{' '}
                      {uploading ? t('common.uploading') : t('common.upload')}
                    </span>
                  </Button>
                </label>
              </CardHeader>
              <CardContent className="p-3 pt-0 sm:px-4 sm:pb-4">
                <AttachmentList
                  items={(attachments ?? []).map((a: any) => ({
                    id: a.id,
                    fileName: a.fileName,
                    contentType: a.contentType,
                    url: a.url,
                  }))}
                  onRemove={(index) => {
                    const a = attachments[index];
                    if (a?.id) deleteAttachment(a.id);
                  }}
                  canRemove={canUpload}
                  emptyLabel={t('taskDetail.noAttachments')}
                />
                {canUpload && (
                  <p className="mt-1 text-[11px] text-muted-foreground">{t('common.dropFilesHint')}</p>
                )}
              </CardContent>
            </Card>
            </FileDropZone>
          </FadeIn>
        </div>

        <div className="space-y-4">
          <FadeIn delay={0.1}>
            <Card>
              <CardContent className="p-3.5 sm:p-4 space-y-3">
                {task?.number != null && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t('common.taskId')}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-primary">
                      {formatTaskNumber(task.number)}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t('common.status')}
                  </span>
                  <div
                    className="mt-1 text-xs font-medium px-2 py-0.5 rounded-full inline-block"
                    style={{
                      backgroundColor: STATUS_COLORS[task?.status ?? '']?.bg,
                      color: STATUS_COLORS[task?.status ?? '']?.text,
                    }}
                  >
                    {statusLabels[task?.status ?? ''] ?? ''}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t('common.priority')}
                  </span>
                  <div className="mt-1">
                    <PriorityBadge priority={task?.priority ?? 'MEDIUM'} />
                  </div>
                </div>
                {task?.deadline && (
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t('common.deadline')}
                    </span>
                    <div className="mt-1 flex items-center gap-1 text-xs">
                      <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                      <DeadlineDate
                        date={task.deadline}
                        className={isTaskOverdue(task.deadline, task.status) ? 'font-semibold text-destructive' : undefined}
                      />
                    </div>
                  </div>
                )}
                {task?.createdAt && (
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t('common.createdAt')}
                    </span>
                    <div className="mt-1 flex items-center gap-1 text-xs tabular-nums">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span suppressHydrationWarning>{formatDateTime(task.createdAt)}</span>
                    </div>
                  </div>
                )}
                {task?.department ? (
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t('common.department')}
                    </span>
                    <div className="mt-1 flex items-center gap-1 text-xs">
                      <Building2 className="h-3.5 w-3.5 text-muted-foreground" /> {task.department.name}
                    </div>
                  </div>
                ) : (
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t('common.department')}
                    </span>
                    <div className="mt-1 text-xs text-warning">{t('taskDetail.unclaimedDepartment')}</div>
                  </div>
                )}
                {task?.originDepartment &&
                  task?.department &&
                  task.originDepartment.id !== task.department.id && (
                    <div>
                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        {t('taskDetail.originDepartment')}
                      </span>
                      <div className="mt-1 flex items-center gap-1 text-xs">
                        <Building2 className="h-3.5 w-3.5 text-muted-foreground" />{' '}
                        {task.originDepartment.name}
                      </div>
                    </div>
                  )}
                {taskAssignees.length > 0 ? (
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {taskAssignees.length > 1 ? t('common.assignees') : t('common.assignee')}
                    </span>
                    <div className="mt-1 space-y-0.5">
                      {taskAssignees.map((a) => (
                        <div key={a.id} className="flex items-center gap-1 text-xs">
                          <UserIcon className="h-3.5 w-3.5 text-muted-foreground" /> {a.name}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t('common.assignee')}
                    </span>
                    <div className="mt-1 text-xs text-warning">{t('common.notAssigned')}</div>
                  </div>
                )}
                {task?.creator && (
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t('common.author')}
                    </span>
                    <div className="mt-1 text-xs">{task.creator.name}</div>
                  </div>
                )}
              </CardContent>
            </Card>
          </FadeIn>

          {canAssign && (
            <FadeIn delay={0.12}>
              <Card>
                <CardHeader className="p-3.5 sm:px-4 space-y-0">
                  <CardTitle className="text-sm font-semibold tracking-tight">
                    {t('taskDetail.assignExecutor')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-3 pt-0 sm:px-4 sm:pb-4 space-y-2">
                  <AssigneePicker
                    users={assignableUsers}
                    value={taskAssignees.map((a) => a.id)}
                    onChange={(ids) => assignExecutors(ids)}
                    multiple={canMulti}
                    disabled={assigning}
                    emptyLabel={t('common.notAssigned')}
                    className="text-xs"
                  />
                  {task?.originDepartment &&
                    task?.department &&
                    task.originDepartment.id !== task.department.id && (
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        {t('taskDetail.crossDeptAssignHint', { name: task.originDepartment.name })}
                      </p>
                    )}
                </CardContent>
              </Card>
            </FadeIn>
          )}

          {canEdit && (
            <FadeIn delay={0.13}>
              <Card>
                <CardHeader className="p-3.5 sm:px-4 space-y-0">
                  <CardTitle className="text-sm font-semibold tracking-tight flex items-center gap-1.5">
                    {t('taskDetail.editTask')}
                    <HelpTip text={t('taskDetail.editTaskTip')} />
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 p-3 pt-0 sm:px-4 sm:pb-4">
                  <div className="space-y-1">
                    <Label className="text-xs">{t('tasks.create.titleLabel')}</Label>
                    <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="h-9 text-sm" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('tasks.create.descriptionLabel')}</Label>
                    <MentionTextarea
                      value={editDescription}
                      onChange={setEditDescription}
                      users={deptUsers}
                      rows={3}
                      className="text-[13px]"
                      placeholder={t('taskDetail.mentionHint')}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('common.priority')}</Label>
                    <select
                      className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value)}
                    >
                      {PRIORITY_KEYS.map((k) => (
                        <option key={k} value={k}>
                          {t(`priority.${k}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('common.deadline')}</Label>
                    <DeadlineInput value={editDeadline} onChange={setEditDeadline} />
                  </div>
                  <Button
                    onClick={saveTaskDetails}
                    loading={savingTask}
                    disabled={!editTitle?.trim()}
                    size="sm"
                    className="w-full"
                  >
                    {t('common.save')}
                  </Button>
                </CardContent>
              </Card>
            </FadeIn>
          )}

          {canChangeStatus && (
            <FadeIn delay={0.15}>
              <Card>
                <CardHeader className="p-3.5 sm:px-4 pb-2 space-y-1">
                  <CardTitle className="text-sm font-semibold tracking-tight flex items-center gap-1.5">
                    {t('taskDetail.changeStatus')}
                    <HelpTip text={t('taskDetail.changeStatusTip')} />
                  </CardTitle>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {t('taskDetail.statusFlowHint')}
                  </p>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-1.5 p-3 pt-0 sm:px-4 sm:pb-4">
                  {STATUS_KEYS.map((key) => (
                    <Button
                      key={key}
                      size="xs"
                      variant={task?.status === key ? 'default' : 'outline'}
                      onClick={() => changeStatus(key)}
                      className="text-[11px] h-8"
                    >
                      {statusLabels[key]}
                    </Button>
                  ))}
                </CardContent>
              </Card>
            </FadeIn>
          )}
        </div>
      </div>

      {showSubtaskDialog && (
        <CreateTaskDialog
          parentId={taskId}
          user={user}
          onClose={() => setShowSubtaskDialog(false)}
          onCreated={() => {
            setShowSubtaskDialog(false);
            fetchTask();
          }}
        />
      )}
    </div>
  );
}
