import { onlineFetch } from '../ui/network';

/** Downloads only Deezer artist photos through Wave when the image host blocks browsers. */
export async function downloadArtistPhoto(
  url: string,
  signal?: AbortSignal,
): Promise<File | undefined> {
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== 'https:' ||
      !['cdns-images.dzcdn.net', 'e-cdns-images.dzcdn.net'].includes(parsed.hostname) ||
      parsed.port ||
      parsed.username ||
      parsed.password ||
      !parsed.pathname.startsWith('/images/artist/')
    )
      return undefined;
    const response = await onlineFetch('/api/artist-photo', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: parsed.href }),
    });
    if (!response.ok) return undefined;
    const type = response.headers.get('content-type')?.split(';')[0] ?? '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return undefined;
    const blob = await response.blob();
    if (!blob.size || blob.size > 5 * 1024 * 1024) return undefined;
    return new File([blob], 'artist-photo', { type });
  } catch {
    return undefined;
  }
}
