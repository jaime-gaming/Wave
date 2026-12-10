export const MAX_ARTWORK_FILE_SIZE = 5 * 1024 * 1024;
export const ARTWORK_ACCEPT = 'image/jpeg,image/png,image/webp';
export interface ArtworkAdjustment {
  /** 1 shows the usual square cover; larger values zoom into it. */
  zoom: number;
  /** -100 moves the crop to the left/top edge, 100 to the right/bottom edge. */
  x: number;
  y: number;
}
export const DEFAULT_ARTWORK_ADJUSTMENT: ArtworkAdjustment = { zoom: 1, x: 0, y: 0 };
const MAX_DIMENSION = 40_000_000;
const MAX_STORED_SOURCE_LENGTH = 10_000_000;

export function validateArtworkFile(file: File): void {
  assertFile(file);
}
function assertFile(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Choose a JPEG, PNG, or WebP image.');
  if (!file.size || file.size > MAX_ARTWORK_FILE_SIZE)
    throw new Error('Choose a nonempty image up to 5 MB.');
}

function assertSource(source: string) {
  if (!/^(?:data:image\/(?:jpeg|png|webp);|blob:|https?:)/iu.test(source))
    throw new Error('This cover is not an adjustable image.');
  if (/^data:/iu.test(source) && source.length > MAX_STORED_SOURCE_LENGTH)
    throw new Error('This cover is too large to adjust. Choose a smaller image.');
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('This image could not be read.'));
    if (/^https?:/iu.test(url)) image.crossOrigin = 'anonymous';
    image.src = url;
  });
  if (image.naturalWidth * image.naturalHeight > MAX_DIMENSION)
    throw new Error('Choose an image of up to 40 megapixels.');
  return image;
}

function normalizeAdjustment(adjustment: ArtworkAdjustment): ArtworkAdjustment {
  const zoom = Math.min(4, Math.max(1, Number.isFinite(adjustment.zoom) ? adjustment.zoom : 1));
  const axis = (value: number) => Math.min(100, Math.max(-100, Number.isFinite(value) ? value : 0));
  return { zoom, x: axis(adjustment.x), y: axis(adjustment.y) };
}

function drawAdjusted(image: HTMLImageElement, adjustment: ArtworkAdjustment): string {
  const { zoom, x, y } = normalizeAdjustment(adjustment);
  const canvas = document.createElement('canvas');
  const edge = Math.min(384, image.naturalWidth, image.naturalHeight);
  canvas.width = canvas.height = edge;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image editing is unavailable in this browser.');
  const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
  const spareX = image.naturalWidth - side;
  const spareY = image.naturalHeight - side;
  const sourceX = (spareX / 2) * (1 + x / 100);
  const sourceY = (spareY / 2) * (1 + y / 100);
  ctx.fillStyle = '#1d2230';
  ctx.fillRect(0, 0, edge, edge);
  ctx.drawImage(image, sourceX, sourceY, side, side, 0, 0, edge, edge);
  try {
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    throw new Error('This cover is not available for local editing. Choose another image.');
  }
}

/** Read and optionally reposition a listener's chosen file. */
export async function readArtwork(
  file: File,
  adjustment: ArtworkAdjustment = DEFAULT_ARTWORK_ADJUSTMENT,
): Promise<string> {
  assertFile(file);
  const url = URL.createObjectURL(file);
  try {
    return drawAdjusted(await loadImage(url), adjustment);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reposition an already stored local cover without changing its crop to a new aspect. */
export async function adjustArtwork(
  source: string,
  adjustment: ArtworkAdjustment,
): Promise<string> {
  assertSource(source);
  return drawAdjusted(await loadImage(source), adjustment);
}
