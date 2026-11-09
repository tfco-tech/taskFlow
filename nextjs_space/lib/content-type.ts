/** True for raster images suitable for inline preview (not SVG). */
export function isImageContentType(contentType?: string | null): boolean {
  if (!contentType) return false;
  return contentType.startsWith('image/') && contentType !== 'image/svg+xml';
}

/** Guess image from file name when type is missing. */
export function isImageFileName(fileName?: string | null): boolean {
  if (!fileName) return false;
  return /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(fileName);
}

export function isImageAttachment(contentType?: string | null, fileName?: string | null): boolean {
  return isImageContentType(contentType) || (!contentType && isImageFileName(fileName));
}

/** True for common video types suitable for inline preview. */
export function isVideoContentType(contentType?: string | null): boolean {
  if (!contentType) return false;
  return (
    contentType.startsWith('video/') &&
    /^(video\/(mp4|webm|ogg|quicktime|x-msvideo|x-matroska))$/i.test(contentType)
  );
}

export function isVideoFileName(fileName?: string | null): boolean {
  if (!fileName) return false;
  return /\.(mp4|webm|mov|ogg|ogv|m4v)$/i.test(fileName);
}

export function isVideoAttachment(contentType?: string | null, fileName?: string | null): boolean {
  if (isVideoContentType(contentType)) return true;
  if (contentType && contentType !== 'application/octet-stream') return false;
  return isVideoFileName(fileName);
}

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

const ALLOWED_UPLOAD_PREFIXES = ['image/', 'video/', 'audio/', 'text/'] as const;
const ALLOWED_UPLOAD_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/octet-stream',
]);

/**
 * Allowed by name because browsers often report these with an empty or unlisted MIME type.
 * Safe to extend: /api/files and signed S3 URLs serve anything but images/video/audio as a download.
 */
const UPLOAD_FILE_EXTENSIONS = [
  'mp4', 'webm', 'mov', 'ogg',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf',
  'txt', 'csv', 'json', 'xml', 'md', 'log',
  'zip', 'rar', '7z', 'tar', 'gz', 'tgz',
  'patch', 'diff', 'gpatch',
];
const UPLOAD_EXTENSION_RE = new RegExp(`\\.(${UPLOAD_FILE_EXTENSIONS.join('|')})$`, 'i');

/** Accept for file inputs: images, video, audio, text, documents, archives. */
export const UPLOAD_ACCEPT = [
  'image/*',
  'video/*',
  'audio/*',
  'text/*',
  ...UPLOAD_FILE_EXTENSIONS.map((ext) => `.${ext}`),
].join(',');

export function isAllowedUpload(contentType: string, fileName: string, size: number): string | null {
  if (size > MAX_UPLOAD_BYTES) {
    return 'FILE_TOO_LARGE';
  }
  const type = (contentType || 'application/octet-stream').toLowerCase();
  if (ALLOWED_UPLOAD_PREFIXES.some((p) => type.startsWith(p))) return null;
  if (ALLOWED_UPLOAD_TYPES.has(type)) return null;
  if (isVideoFileName(fileName) || isImageFileName(fileName)) return null;
  if (UPLOAD_EXTENSION_RE.test(fileName)) return null;
  return 'FILE_TYPE_NOT_ALLOWED';
}
