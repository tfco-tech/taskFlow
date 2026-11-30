import fs from 'fs/promises';
import path from 'path';
import { createReadStream } from 'fs';
import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createS3Client, getBucketConfig } from './aws-config';

export const LOCAL_STORAGE_PREFIX = 'local:';

export const UPLOAD_DIR =path.join(process.cwd(), 'data', 'uploads');

function shouldServeInline(contentType: string): boolean {
  return (
    (contentType.startsWith('image/') && contentType !== 'image/svg+xml') ||
    contentType.startsWith('video/') ||
    contentType.startsWith('audio/')
  );
}

export function useLocalStorage(): boolean {
  return !process.env.AWS_BUCKET_NAME?.trim();
}

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^\w.\-()+\s]/g, '_').replace(/\s+/g, '_').slice(0, 180);
}

function localRelativePath(storedName: string): string {
  return `uploads/${storedName}`;
}

function resolveLocalDiskPath(relativePath: string): string {
  const normalized = relativePath.replace(/^uploads\//, '');
  const full = path.resolve(UPLOAD_DIR, normalized);
  if (!full.startsWith(path.resolve(UPLOAD_DIR))) {
    throw new Error('Invalid file path');
  }
  return full;
}

export function isLocalStoragePath(cloudStoragePath: string): boolean {
  return cloudStoragePath.startsWith(LOCAL_STORAGE_PREFIX);
}

export function localPathFromStorageKey(cloudStoragePath: string): string {
  return cloudStoragePath.slice(LOCAL_STORAGE_PREFIX.length);
}

/** Save bytes and return storage key (local:… or S3 key). */
export async function saveUploadedFile(
  data: Buffer,
  fileName: string,
  contentType: string,
  isPublic = false,
): Promise<{ cloud_storage_path: string; fileName: string; contentType: string }> {
  const safeName = `${Date.now()}-${sanitizeFileName(fileName)}`;

  if (useLocalStorage()) {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const rel = localRelativePath(safeName);
    await fs.writeFile(resolveLocalDiskPath(rel), data);
    return {
      cloud_storage_path: `${LOCAL_STORAGE_PREFIX}${rel}`,
      fileName,
      contentType: contentType || 'application/octet-stream',
    };
  }

  const s3 = createS3Client();
  const { bucketName, folderPrefix } = getBucketConfig();
  const prefix = isPublic ? `${folderPrefix}public/uploads` : `${folderPrefix}uploads`;
  const cloud_storage_path = `${prefix}/${safeName}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: cloud_storage_path,
      Body: data,
      ContentType: contentType || 'application/octet-stream',
    }),
  );

  return {
    cloud_storage_path,
    fileName,
    contentType: contentType || 'application/octet-stream',
  };
}

/** Partial chunked uploads live here; same volume as UPLOAD_DIR so finishing is a rename. */
export const INCOMING_DIR = path.join(UPLOAD_DIR, '.incoming');

/** Store a finished file from disk (moved, not copied, for local storage) and return its storage key. */
export async function saveUploadedFileFromPath(
  tempPath: string,
  size: number,
  fileName: string,
  contentType: string,
  isPublic = false,
): Promise<{ cloud_storage_path: string; fileName: string; contentType: string }> {
  const safeName = `${Date.now()}-${sanitizeFileName(fileName)}`;
  const type = contentType || 'application/octet-stream';

  if (useLocalStorage()) {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const rel = localRelativePath(safeName);
    await fs.rename(tempPath, resolveLocalDiskPath(rel));
    return { cloud_storage_path: `${LOCAL_STORAGE_PREFIX}${rel}`, fileName, contentType: type };
  }

  const s3 = createS3Client();
  const { bucketName, folderPrefix } = getBucketConfig();
  const prefix = isPublic ? `${folderPrefix}public/uploads` : `${folderPrefix}uploads`;
  const cloud_storage_path = `${prefix}/${safeName}`;

  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: cloud_storage_path,
        Body: createReadStream(tempPath),
        ContentLength: size,
        ContentType: type,
      }),
    );
  } finally {
    await fs.unlink(tempPath).catch(() => undefined);
  }

  return { cloud_storage_path, fileName, contentType: type };
}

export async function getFileUrl(
  cloudStoragePath: string,
  contentType: string,
  isPublic: boolean,
): Promise<string> {
  if (isLocalStoragePath(cloudStoragePath)) {
    const rel = localPathFromStorageKey(cloudStoragePath);
    return `/api/files/${rel.split('/').map(encodeURIComponent).join('/')}`;
  }

  const { bucketName } = getBucketConfig();

  if (isPublic) {
    const region = process.env.AWS_REGION ?? 'us-east-1';
    const encodedPath = cloudStoragePath.split('/').map(encodeURIComponent).join('/');
    return `https://${bucketName}.s3.${region}.amazonaws.com/${encodedPath}`;
  }

  const s3 = createS3Client();
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: cloudStoragePath,
    ResponseContentDisposition: shouldServeInline(contentType) ? 'inline' : 'attachment',
  });

  return getSignedUrl(s3, command, { expiresIn: 3600 });
}

export async function deleteStoredFile(cloudStoragePath: string): Promise<void> {
  if (isLocalStoragePath(cloudStoragePath)) {
    const rel = localPathFromStorageKey(cloudStoragePath);
    await fs.unlink(resolveLocalDiskPath(rel)).catch(() => undefined);
    return;
  }

  const s3 = createS3Client();
  const { bucketName } = getBucketConfig();
  await s3.send(
    new DeleteObjectCommand({
      Bucket: bucketName,
      Key: cloudStoragePath,
    }),
  );
}

export async function readLocalFileStream(relativePath: string): Promise<{
  stream: ReturnType<typeof createReadStream>;
  contentType: string;
  fileName: string;
}> {
  // Dot-folders (e.g. .incoming partial uploads) are internal, never served.
  if (relativePath.split('/').some((seg) => seg.startsWith('.'))) throw new Error('Invalid file path');
  const diskPath = resolveLocalDiskPath(relativePath.replace(/^uploads\//, ''));
  const stat = await fs.stat(diskPath);
  if (!stat.isFile()) throw new Error('Not a file');

  const ext = path.extname(diskPath).toLowerCase();
  const mime: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.ogg': 'video/ogg',
    '.ogv': 'video/ogg',
    '.m4v': 'video/mp4',
  };

  return {
    stream: createReadStream(diskPath),
    contentType: mime[ext] ?? 'application/octet-stream',
    fileName: path.basename(diskPath),
  };
}
