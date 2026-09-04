/** Upload a single file and register it as a task attachment. */
export async function uploadTaskAttachment(taskId: string, file: File): Promise<void> {
  const form = new FormData();
  form.append('file', file);

  const uploadRes = await fetch('/api/upload', { method: 'POST', body: form });
  if (!uploadRes.ok) {
    const err = await uploadRes.json().catch(() => ({}));
    throw new Error(err?.error ?? 'Upload failed');
  }

  const { cloud_storage_path, fileName, contentType } = await uploadRes.json();

  const attachRes = await fetch(`/api/tasks/${taskId}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: fileName ?? file.name,
      contentType: contentType ?? file.type ?? 'application/octet-stream',
      cloudStoragePath: cloud_storage_path,
      isPublic: false,
    }),
  });
  if (!attachRes.ok) {
    const err = await attachRes.json().catch(() => ({}));
    throw new Error(err?.error ?? 'Attachment save failed');
  }
}

export async function uploadTaskAttachments(taskId: string, files: File[]): Promise<void> {
  for (const file of files) {
    await uploadTaskAttachment(taskId, file);
  }
}
