export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { saveUploadedFile, useLocalStorage } from '@/lib/file-storage';
import { isAllowedUpload, MAX_UPLOAD_BYTES } from '@/lib/content-type';

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'Файл не передано' }, { status: 400 });
    }

    const fileName = (file as File).name || 'file';
    const contentType = file.type || 'application/octet-stream';
    const size = file.size ?? 0;

    const deny = isAllowedUpload(contentType, fileName, size);
    if (deny === 'FILE_TOO_LARGE') {
      return NextResponse.json(
        { error: `Файл занадто великий (макс. ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} МБ)` },
        { status: 400 },
      );
    }
    if (deny === 'FILE_TYPE_NOT_ALLOWED') {
      return NextResponse.json({ error: 'Тип файлу не дозволено' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const result = await saveUploadedFile(buffer, fileName, contentType, false);
    return NextResponse.json(result);
  } catch (e: unknown) {
    console.error('POST /api/upload', e);
    const msg = e instanceof Error ? e.message : 'Upload failed';
    if (!useLocalStorage() && msg.includes('credentials')) {
      return NextResponse.json(
        { error: 'S3 не налаштовано. Залиште AWS_BUCKET_NAME порожнім для локальних файлів або додайте ключі AWS.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: msg || 'Помилка завантаження' }, { status: 500 });
  }
}
