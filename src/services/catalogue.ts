import { onlineFetch } from '../ui/network';
import { searchRetryDelay } from './searchRetry';
import type { CatalogueRelease } from '../domain/catalogue';

export const CATALOGUE_ROOT = 'https://itunes.apple.com';
export const CATALOGUE_TIMEOUT_MS = 7_000;
export const CATALOGUE_RESULT_LIMIT = 20;

interface ItunesTrack {
  trackName?: unknown;
  artistName?: unknown;
  collectionName?: unknown;
  releaseDate?: unknown;
  primaryGenreName?: unknown;
  trackTimeMillis?: unknown;
  artworkUrl100?: unknown;
  trackNumber?: unknown;
  discNumber?: unknown;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function number(value: unknown, key: 'trackNumber' | 'discNumber'): Partial<CatalogueRelease> {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? { [key]: Math.round(parsed) } : {};
}

function year(value: unknown): number | undefined {
  const raw = text(value);
  if (!raw) return undefined;

  const match = raw.match(/^(\d{4})/u);
  const parsed = match ? Number(match[1]) : Number(raw);
  return Number.isFinite(parsed) && parsed > 1000 ? parsed : undefined;
}

function cover(value: unknown): string | undefined {
  const url = text(value);
  if (!url.startsWith('https://')) return undefined;
  return url.replace(/\/\d+x\d+bb\.(jpg|png)$/u, '/600x600bb.$1');
}

export function parseCatalogueResults(payload: unknown): CatalogueRelease[] {
  if (!payload || typeof payload !== 'object') return [];
  const results = (payload as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const releases: CatalogueRelease[] = [];
  for (const entry of results as ItunesTrack[]) {
    const title = text(entry.trackName);
    const artist = text(entry.artistName);
    if (!title || !artist) continue;
    const milliseconds = Number(entry.trackTimeMillis);
    const artworkUrl = cover(entry.artworkUrl100);
    const genre = text(entry.primaryGenreName);
    const released = year(entry.releaseDate);
    releases.push({
      title,
      artist,
      album: text(entry.collectionName),
      ...(released ? { year: released } : {}),
      ...(genre ? { genre } : {}),
      ...(Number.isFinite(milliseconds) && milliseconds > 0
        ? { duration: Math.round(milliseconds / 1000) }
        : {}),
      ...(artworkUrl ? { artworkUrl } : {}),
      ...number(entry.trackNumber, 'trackNumber'),
      ...number(entry.discNumber, 'discNumber'),
    });
  }
  return releases;
}

export async function searchCatalogue(
  term: string,
  options: {
    signal?: AbortSignal;
    country?: string;
    onUnavailable?: (retryAfterMs?: number) => void;
  } = {},
): Promise<CatalogueRelease[]> {
  const query = term.trim();
  if (!query) return [];
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) abort();
  const timer = setTimeout(abort, CATALOGUE_TIMEOUT_MS);
  try {
    const country = (options.country ?? 'US').toUpperCase().slice(0, 2);
    const url = `${CATALOGUE_ROOT}/search?${new URLSearchParams({
      term: query,
      entity: 'song',
      limit: String(CATALOGUE_RESULT_LIMIT),
      country,
    })}`;
    const response = await onlineFetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      options.onUnavailable?.(searchRetryDelay(response));
      await response.body?.cancel().catch(() => undefined);
      return [];
    }
    return parseCatalogueResults(JSON.parse(await response.text()));
  } catch {
    if (!options.signal?.aborted) options.onUnavailable?.();
    return [];
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

export async function downloadCover(url: string, signal?: AbortSignal): Promise<File | undefined> {
  if (!url.startsWith('https://')) return undefined;
  try {
    const response = await onlineFetch(url, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return undefined;
    }
    const blob = await response.blob();
    if (!blob.size || blob.size > 6 * 1024 * 1024) return undefined;
    const extension = blob.type === 'image/png' ? 'png' : 'jpg';
    return new File([blob], `cover.${extension}`, { type: blob.type || 'image/jpeg' });
  } catch {
    return undefined;
  }
}

export function preferredCountry(locale = globalThis.navigator?.language): string {
  const region = (locale ?? '').split('-')[1];
  return /^[A-Za-z]{2}$/u.test(region ?? '') ? region!.toUpperCase() : 'US';
}
