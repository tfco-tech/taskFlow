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
