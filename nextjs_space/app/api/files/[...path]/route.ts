export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { readLocalFileStream } from '@/lib/file-storage';
import { isImageContentType } from '@/lib/content-type';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { path: segments } = await params;
  if (!segments?.length || segments.some((p) => p.includes('..'))) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
  }

  const relativePath = segments.join('/');

  try {
    const { stream, contentType, fileName } = await readLocalFileStream(relativePath);
    const inline = isImageContentType(contentType) || contentType.startsWith('video/') || contentType.startsWith('audio/');
    const disposition = inline ? 'inline' : 'attachment';

    return new NextResponse(stream as unknown as BodyInit, {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `${disposition}; filename="${encodeURIComponent(fileName)}"`,
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }
}
