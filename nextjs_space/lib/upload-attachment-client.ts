/** Upload a file to storage; returns metadata for later attachment registration. */
export async function uploadFileOnly(file: File): Promise<{
  fileName: string;
  contentType: string;
  cloudStoragePath: string;
}> {
  const form = new FormData();
  form.append('file', file);

  const uploadRes = await fetch('/api/upload', { method: 'POST', body: form });
  if (!uploadRes.ok) {
    const err = await uploadRes.json().catch(() => ({}));
    throw new Error(err?.error ?? 'Upload failed');
  }

  const { cloud_storage_path, fileName, contentType } = await uploadRes.json();
  return {
    fileName: fileName ?? file.name,
    contentType: contentType ?? file.type ?? 'application/octet-stream',
    cloudStoragePath: cloud_storage_path,
  };
}

/** Upload a single file and register it as a task attachment. */
export async function uploadTaskAttachment(taskId: string, file: File): Promise<void> {
  const uploaded = await uploadFileOnly(file);

  const attachRes = await fetch(`/api/tasks/${taskId}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: uploaded.fileName,
      contentType: uploaded.contentType,
      cloudStoragePath: uploaded.cloudStoragePath,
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

