'use client';

import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { HelpTip } from '@/components/ui/help-tip';
import { DeadlineInput, parseDeadlineInput } from '@/components/deadline-input';
import { TaskFileUploadField } from '@/components/task-attachments';
import { filesFromPaste } from '@/components/file-drop-zone';
import { MentionTextarea } from '@/components/mention-textarea';
import { describeFailedUploads, uploadTaskAttachments } from '@/lib/upload-attachment-client';
import { toast } from 'sonner';
import { useTranslation } from '@/context/locale-context';
import { PRIORITY_KEYS } from '@/lib/i18n/dictionaries';
import { hasAdminAccess } from '@/lib/admin-access';
import { userCanMultiAssign } from '@/lib/task-assignees';
import { AssigneePicker } from '@/components/assignee-picker';

/** Sentinel: route task to all department heads until one claims it. */
const ALL_HEADS_VALUE = '__ALL_HEADS__';

interface Props {
  onClose: () => void;
  onCreated: () => void;
  parentId?: string;
  user?: {
    id: string;
    role: string;
    departmentId: string | null;
    isSuperAdmin?: boolean;
    canMultiAssign?: boolean;
  };
}

export function CreateTaskDialog({ onClose, onCreated, parentId, user }: Props) {
  const { t } = useTranslation();
  const isAdminUser = hasAdminAccess(user);
  const canMulti = userCanMultiAssign(user);
  const isEmployee = !isAdminUser && user?.role === 'EMPLOYEE';
  const isHead = !isAdminUser && user?.role === 'HEAD';
  const isEmployeeSubtask = isEmployee && !!parentId;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [deadline, setDeadline] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/departments').then(r => r.json()).then(d => setDepartments(Array.isArray(d) ? d : []));
    fetch('/api/users').then(r => r.json()).then(d => setUsers(Array.isArray(d) ? d : []));
  }, []);

  useEffect(() => {
    if (isEmployee && user?.departmentId && !departmentId) {
      setDepartmentId(user.departmentId);
    }
  }, [isEmployee, user?.departmentId, departmentId]);

  const filteredUsers =
    departmentId && departmentId !== ALL_HEADS_VALUE
      ? users.filter((u: any) => u?.departmentId === departmentId)
      : users;

  const isAllHeads = !parentId && departmentId === ALL_HEADS_VALUE;

  const isCrossDepartment =
    !isAdminUser &&
    !parentId &&
    !isAllHeads &&
    !!user?.departmentId &&
    !!departmentId &&
    departmentId !== user.departmentId &&
    (isHead || isEmployee);

  const isSameDepartment =
    isEmployee && !isAllHeads && !!departmentId && departmentId === user?.departmentId;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isEmployee && !parentId && !departmentId) {
      toast.error(t('tasks.create.departmentRequired'));
      return;
    }
    let parsedDeadline: Date | null = null;
    if (deadline.trim()) {
      parsedDeadline = parseDeadlineInput(deadline);
      if (!parsedDeadline) {
        toast.error(t('common.invalidDeadline'));
        return;
      }
    }
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        title,
        description: description || null,
        priority,
        deadline: parsedDeadline?.toISOString() ?? null,
        parentId: parentId || null,
      };
      if (!isEmployeeSubtask) {
        if (isAllHeads) {
          payload.departmentId = null;
          payload.unassignedDepartment = true;
        } else {
          payload.departmentId = departmentId || null;
        }
      }
      if (isHead || isAdminUser || (isEmployee && canMulti && isSameDepartment)) {
        payload.assigneeIds =
          isCrossDepartment || isAllHeads ? [] : assigneeIds;
      }
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) { const data = await res.json(); toast.error(data?.error ?? t('common.error')); return; }
      const created = await res.json();
      if (pendingFiles.length > 0 && created?.id) {
        const { failed } = await uploadTaskAttachments(created.id, pendingFiles);
        if (failed.length > 0) {
          toast.error(`${t('tasks.create.attachmentsPartialFailed')}: ${describeFailedUploads(failed)}`);
        }
      }
      toast.success(
        parentId
          ? t('tasks.create.subtaskCreated')
          : isAllHeads
            ? t('tasks.create.allHeadsCreated')
            : isEmployee
              ? (isCrossDepartment ? t('tasks.create.employeeCrossDeptCreated') : t('tasks.create.employeeCreated'))
              : t('tasks.create.created'),
      );
      onCreated();
    } catch { toast.error(t('common.serverError')); } finally { setLoading(false); }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden p-0 sm:max-h-[calc(100dvh-2rem)]">
        <DialogHeader className="shrink-0 space-y-1.5 border-b border-border px-6 py-4 pr-12 text-left">
          <DialogTitle>{parentId ? t('tasks.create.newSubtask') : t('tasks.create.newTask')}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {isEmployeeSubtask
              ? t('tasks.create.employeeSubtaskSubtitle')
              : isEmployee
                ? t('tasks.create.employeeSubtitle')
                : t('tasks.create.subtitle')}
          </p>
        </DialogHeader>
        <form
          onSubmit={handleSubmit}
          onPaste={(e) => {
            const pasted = filesFromPaste(e);
            if (pasted.length === 0) return;
            e.preventDefault();
            setPendingFiles((prev) => [...prev, ...pasted]);
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-4 [-webkit-overflow-scrolling:touch]">
          <div className="space-y-2"><Label>{t('tasks.create.titleLabel')}</Label><Input value={title} onChange={e => setTitle(e.target.value)} placeholder={t('tasks.create.titlePlaceholder')} required /></div>
          <div className="space-y-2">
            <Label>{t('tasks.create.descriptionLabel')}</Label>
            <MentionTextarea
              value={description}
              onChange={setDescription}
              users={users}
              rows={3}
              placeholder={t('tasks.create.descriptionPlaceholder')}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">{t('common.priority')} <HelpTip text={t('tasks.create.priorityTip')} /></Label>
              <select className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm" value={priority} onChange={e => setPriority(e.target.value)}>
                {PRIORITY_KEYS.map((k) => <option key={k} value={k}>{t(`priority.${k}`)}</option>)}
              </select>
            </div>
            <div className="space-y-2"><Label className="flex items-center gap-1.5">{t('common.deadline')} <HelpTip text={t('tasks.create.deadlineTip')} /></Label><DeadlineInput value={deadline} onChange={setDeadline} /></div>
          </div>

          {isEmployee ? (
            isEmployeeSubtask ? (
              <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-xs text-muted-foreground">
                {t('tasks.create.employeeSubtaskNote')}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">{t('tasks.create.targetDepartment')} <HelpTip text={t('tasks.create.employeeDepartmentTip')} /></Label>
                  <select
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                    value={departmentId}
                    onChange={e => setDepartmentId(e.target.value)}
                    required
                  >
                    <option value="">{t('common.notSelected')}</option>
                    <option value={ALL_HEADS_VALUE}>{t('tasks.create.allHeadsOption')}</option>
                    {departments.map((d: any) => <option key={d?.id} value={d?.id}>{d?.name}</option>)}
                  </select>
                </div>
                {isAllHeads && (
                  <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-xs text-muted-foreground">
                    {t('tasks.create.allHeadsNote')}
                  </div>
                )}
                {isCrossDepartment && (
                  <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-xs text-muted-foreground">
                    {t('tasks.create.crossDeptNote')}
                  </div>
                )}
                {isSameDepartment && (
                  <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-xs text-muted-foreground">
                    {t('tasks.create.employeeSameDeptNote')}
                  </div>
                )}
                {canMulti && isSameDepartment && (
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5">
                      {t('common.assignees')} <HelpTip text={t('tasks.create.assigneeTip')} />
                    </Label>
                    <AssigneePicker
                      users={filteredUsers}
                      value={assigneeIds}
                      onChange={setAssigneeIds}
                      multiple
                      emptyLabel={t('common.notSelected')}
                    />
                  </div>
                )}
              </>
            )
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">{t('common.department')} <HelpTip text={t('tasks.create.departmentTip')} /></Label>
                  <select
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                    value={departmentId}
                    onChange={e => {
                      setDepartmentId(e.target.value);
                      if (e.target.value === ALL_HEADS_VALUE) setAssigneeIds([]);
                    }}
                  >
                    <option value="">{t('common.notSelected')}</option>
                    <option value={ALL_HEADS_VALUE}>{t('tasks.create.allHeadsOption')}</option>
                    {departments.map((d: any) => <option key={d?.id} value={d?.id}>{d?.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    {canMulti ? t('common.assignees') : t('common.assignee')}{' '}
                    <HelpTip text={t('tasks.create.assigneeTip')} />
                  </Label>
                  <AssigneePicker
                    users={filteredUsers}
                    value={isCrossDepartment || isAllHeads ? [] : assigneeIds}
                    onChange={setAssigneeIds}
                    multiple={canMulti}
                    disabled={isCrossDepartment || isAllHeads}
                    emptyLabel={t('common.notSelected')}
                  />
                </div>
              </div>
              {isAllHeads && (
                <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-xs text-muted-foreground">
                  {t('tasks.create.allHeadsNote')}
                </div>
              )}
              {isCrossDepartment && (
                <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-xs text-muted-foreground">
                  {t('tasks.create.crossDeptNote')}
                </div>
              )}
            </>
          )}

          <TaskFileUploadField
            files={pendingFiles}
            onChange={setPendingFiles}
            disabled={loading}
            label={t('tasks.create.attachmentsLabel')}
            hint={t('tasks.create.attachmentsHint')}
            uploadLabel={t('common.upload')}
            emptyLabel={t('tasks.create.noAttachmentsYet')}
          />
          </div>

          <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-background px-6 py-4">
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={loading}>{t('common.create')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
