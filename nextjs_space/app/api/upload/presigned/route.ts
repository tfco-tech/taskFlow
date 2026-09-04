export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { saveUploadedFile, useLocalStorage } from '@/lib/file-storage';

/** @deprecated Use POST /api/upload — kept for compatibility. */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (useLocalStorage()) {
    return NextResponse.json(
      { error: 'Use POST /api/upload for local file storage' },
      { status: 400 },
    );
  }

  try {
    const { fileName, contentType, isPublic } = await req.json();
    if (!fileName || !contentType) {
      return NextResponse.json({ error: 'fileName та contentType обовʼязкові' }, { status: 400 });
    }

    const { generatePresignedUploadUrl } = await import('@/lib/s3');
    const result = await generatePresignedUploadUrl(fileName, contentType, isPublic ?? false);
    return NextResponse.json(result);
  } catch (e: unknown) {
    console.error('POST /api/upload/presigned', e);
    return NextResponse.json(
      { error: 'S3 не налаштовано. Залиште AWS_BUCKET_NAME порожнім для локального збереження файлів.' },
      { status: 503 },
    );
  }
}

