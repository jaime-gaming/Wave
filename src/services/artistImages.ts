import { onlineFetch } from '../ui/network';

export interface ArtistImageResult {
  artist: string;
  title?: string;
  imageUrl: string;
  provider: 'Wikipedia';
}

/**
 * Ask Wave's service for a profile photo hosted on Wikimedia. The service
 * validates the Wikipedia page and the picture host, and the client repeats
 * the host check before the download goes through the bounded proxy.
 */
export async function searchWikipediaArtistImage(
  name: string,
  signal?: AbortSignal,
): Promise<ArtistImageResult[]> {
  const query = name.trim();
  if (query.length < 2 || signal?.aborted) return [];
  try {
    const response = await onlineFetch('/api/artist-image', {
      method: 'POST',
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'content-type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        name: query,
        lang: typeof navigator !== 'undefined' ? navigator.language : 'en',
      }),
    });
    if (!response.ok) return [];
    const payload = (await response.json().catch(() => null)) as {
      results?: unknown;
    } | null;
    const rows = Array.isArray(payload?.results) ? payload.results : [];
    return rows.flatMap((value): ArtistImageResult[] => {
      if (!value || typeof value !== 'object') return [];
      const row = value as { artist?: unknown; title?: unknown; imageUrl?: unknown };
      if (typeof row.imageUrl !== 'string') return [];
      try {
        const url = new URL(row.imageUrl);
        if (url.protocol !== 'https:' || url.hostname !== 'upload.wikimedia.org') return [];
        if (!url.pathname.startsWith('/wikipedia/')) return [];
        return [
          {
            artist: typeof row.artist === 'string' ? row.artist : query,
            ...(typeof row.title === 'string' ? { title: row.title } : {}),
            imageUrl: url.href,
            provider: 'Wikipedia',
          },
        ];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}
