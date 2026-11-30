export type UploadedFile = {
  fileName: string;
  contentType: string;
  cloudStoragePath: string;
};

export type FailedUpload = {
  file: File;
  error: string;
};

/**
 * Chunk size for /api/upload/chunk. Kept well under nginx's default 1 MB request body limit,
 * so large files (videos) are not rejected with HTTP 413 by a reverse proxy.
 */
const UPLOAD_CHUNK_BYTES = 768 * 1024;
const CHUNK_RETRIES = 3;

function newUploadId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

async function sendChunk(file: File, uploadId: string, offset: number): Promise<Response> {
  const chunk = file.slice(offset, offset + UPLOAD_CHUNK_BYTES);
  const headers = {
    'Content-Type': 'application/octet-stream',
    'x-upload-id': uploadId,
    'x-chunk-offset': String(offset),
    'x-file-size': String(file.size),
    'x-file-name': encodeURIComponent(file.name || 'file'),
    'x-file-type': file.type || 'application/octet-stream',
  };
  let lastError: unknown;
  for (let attempt = 0; attempt < CHUNK_RETRIES; attempt += 1) {
    try {
      const res = await fetch('/api/upload/chunk', { method: 'POST', headers, body: chunk });
      // Retry only gateway/network hiccups; 4xx answers (type, size, auth) are final.
      if (res.status < 500 || attempt === CHUNK_RETRIES - 1) return res;
    } catch (e: unknown) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upload failed (network error)');
}

/** Upload a file to storage; returns metadata for later attachment registration. */
export async function uploadFileOnly(file: File): Promise<UploadedFile> {
  const uploadId = newUploadId();
  let offset = 0;
  let uploadRes: Response;
  do {
    uploadRes = await sendChunk(file, uploadId, offset);
    if (!uploadRes.ok) {
      // A reverse proxy rejection (e.g. 413) has no JSON body, so keep the status for diagnosis.
      const err = await uploadRes.json().catch(() => ({}));
      throw new Error(err?.error ?? `Upload failed (HTTP ${uploadRes.status})`);
    }
    offset = Math.min(offset + UPLOAD_CHUNK_BYTES, file.size);
  } while (offset < file.size);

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
    throw new Error(err?.error ?? `Attachment save failed (HTTP ${attachRes.status})`);
  }
}

function toFailedUpload(file: File, e: unknown): FailedUpload {
  return { file, error: e instanceof Error ? e.message : 'Upload failed' };
}

/** Upload every file to storage; one failed file does not stop the others. */
export async function uploadFilesOnly(
  files: File[],
): Promise<{ uploaded: UploadedFile[]; failed: FailedUpload[] }> {
  const uploaded: UploadedFile[] = [];
  const failed: FailedUpload[] = [];
  for (const file of files) {
    try {
      uploaded.push(await uploadFileOnly(file));
    } catch (e: unknown) {
      failed.push(toFailedUpload(file, e));
    }
  }
  return { uploaded, failed };
}

/** Attach every file to the task; one failed file does not stop the others. */
export async function uploadTaskAttachments(
  taskId: string,
  files: File[],
): Promise<{ uploadedCount: number; failed: FailedUpload[] }> {
  let uploadedCount = 0;
  const failed: FailedUpload[] = [];
  for (const file of files) {
    try {
      await uploadTaskAttachment(taskId, file);
      uploadedCount += 1;
    } catch (e: unknown) {
      failed.push(toFailedUpload(file, e));
    }
  }
  return { uploadedCount, failed };
}

/** "a.png: too large; b.zip: type not allowed" for a user-facing error toast. */
export function describeFailedUploads(failed: FailedUpload[]): string {
  return failed.map((f) => `${f.file.name}: ${f.error}`).join('; ');
}
