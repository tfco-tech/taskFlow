export const dynamic = 'force-dynamic';

import fs from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { INCOMING_DIR, saveUploadedFileFromPath, useLocalStorage } from '@/lib/file-storage';
import { isAllowedUpload, MAX_UPLOAD_BYTES } from '@/lib/content-type';

/**
 * Chunked upload: the browser sends a file as sequential raw-byte chunks, each small enough
 * to pass a reverse proxy's request body limit (nginx defaults to 1 MB → HTTP 413).
 *
 * Headers: x-upload-id, x-chunk-offset, x-file-size, x-file-name (URI-encoded), x-file-type.
 * Each chunk is written at its offset; the chunk that completes the file stores it and returns
 * the same JSON as POST /api/upload. Earlier chunks return { received }.
 */

/** Must stay above the client chunk size (UPLOAD_CHUNK_BYTES) and below common proxy limits. */
const MAX_CHUNK_BYTES = 1024 * 1024;
const STALE_PART_MS = 24 * 60 * 60 * 1000;
const UPLOAD_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

async function removeStaleParts(): Promise<void> {
  const names = await fs.readdir(INCOMING_DIR).catch(() => [] as string[]);
  const now = Date.now();
  await Promise.all(
    names.map(async (name) => {
      const full = path.join(INCOMING_DIR, name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && now - stat.mtimeMs > STALE_PART_MS) await fs.unlink(full).catch(() => undefined);
    }),
  );
}

export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return bad('Unauthorized', 401);
  }

  const uploadId = req.headers.get('x-upload-id') ?? '';
  const offset = Number(req.headers.get('x-chunk-offset'));
  const totalSize = Number(req.headers.get('x-file-size'));
  let fileName = 'file';
  try {
    fileName = decodeURIComponent(req.headers.get('x-file-name') ?? '') || 'file';
  } catch {
    return bad('Invalid file name');
  }
  const contentType = req.headers.get('x-file-type') || 'application/octet-stream';

  if (!UPLOAD_ID_RE.test(uploadId)) return bad('Invalid upload id');
  if (!Number.isSafeInteger(offset) || offset < 0) return bad('Invalid chunk offset');
  if (!Number.isSafeInteger(totalSize) || totalSize < 0) return bad('Invalid file size');

  const deny = isAllowedUpload(contentType, fileName, totalSize);
  if (deny === 'FILE_TOO_LARGE') {
    return bad(`Файл занадто великий (макс. ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} МБ)`);
  }
  if (deny === 'FILE_TYPE_NOT_ALLOWED') {
    return bad('Тип файлу не дозволено');
  }

  const chunk = Buffer.from(await req.arrayBuffer());
  if (chunk.length > MAX_CHUNK_BYTES) return bad('Chunk too large', 413);
  if (offset + chunk.length > totalSize) return bad('Chunk exceeds file size');

  // Scoped by user so one user cannot write into another user's upload.
  const safeUserId = String(userId).replace(/[^A-Za-z0-9_-]/g, '_');
  const partPath = path.join(INCOMING_DIR, `${safeUserId}-${uploadId}.part`);

  try {
    await fs.mkdir(INCOMING_DIR, { recursive: true });
    if (offset === 0) {
      await removeStaleParts();
      await fs.writeFile(partPath, chunk);
    } else {
      const stat = await fs.stat(partPath).catch(() => null);
      // A retried chunk may land on bytes already written; a gap means a lost chunk.
      if (!stat || stat.size < offset) return bad('Upload chunk out of order', 409);
      const handle = await fs.open(partPath, 'r+');
      try {
        await handle.truncate(offset);
        await handle.write(chunk, 0, chunk.length, offset);
      } finally {
        await handle.close();
      }
    }

    const received = offset + chunk.length;
    if (received < totalSize) {
      return NextResponse.json({ received });
    }

    const result = await saveUploadedFileFromPath(partPath, totalSize, fileName, contentType, false);
    return NextResponse.json(result);
  } catch (e: unknown) {
    console.error('POST /api/upload/chunk', e);
    await fs.unlink(partPath).catch(() => undefined);
    const msg = e instanceof Error ? e.message : 'Upload failed';
    if (!useLocalStorage() && msg.includes('credentials')) {
      return bad('S3 не налаштовано. Залиште AWS_BUCKET_NAME порожнім для локальних файлів або додайте ключі AWS.', 503);
    }
    return bad(msg || 'Помилка завантаження', 500);
  }
}
