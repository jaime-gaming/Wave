import { canonical, mainArtist } from './lyricsMatch';

/**
 * Validation for artist profile images that come from outside Deezer. The
 * Wikipedia REST summary endpoint answers with the page for a title,
 * following redirects; we accept it only when it is clearly an artist page
 * and the picture is served by Wikimedia's CDN.
 */

const ARTIST_HINT =
  /\b(singers?|songwriters?|rappers?|musici(an|ans)|music groups?|boy bands?|girl groups?|rock bands?|pop bands?|bands?|orchestras?|choirs?|composers?|producers?|disc jockeys?|djs?|artists?|cantantes?|cantautores?|m[úu]sicos?|bandas?|grupos? musical(es)?|raperos?|compositores?|orquestas?|coros?|productores?|artistas?)\b/iu;

export function descriptionLooksLikeArtist(text: string): boolean {
  return ARTIST_HINT.test(text);
}

/** Canonical form used to compare an artist name with a page title. */
const nameKey = (value: string) => canonical(mainArtist(value));

export function pageTitleMatchesArtist(title: string, artist: string): boolean {
  const a = nameKey(title);
  const b = nameKey(artist);
  if (!a || !b) return false;
  if (a === b) return true;
  // "Shakira (singer)" vs "Shakira", "Queen (band)" vs "Queen".
  return a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

export interface ArtistImageResult {
  artist: string;
  title: string;
  imageUrl: string;
  provider: 'Wikipedia';
}

/**
 * Turn a Wikipedia REST summary payload into an accepted result, or reject
 * it. Disambiguation pages, pages that are clearly not about a music artist
 * and non-Wikimedia pictures are refused.
 */
export function wikipediaSummaryImage(value: unknown, artist: string): ArtistImageResult | null {
  if (!value || typeof value !== 'object') return null;
  const summary = value as {
    type?: unknown;
    title?: unknown;
    description?: unknown;
    extract?: unknown;
    thumbnail?: { source?: unknown };
  };
  if (summary.type !== 'standard') return null;
  const title = typeof summary.title === 'string' ? summary.title.trim() : '';
  if (!title || !pageTitleMatchesArtist(title, artist)) return null;
  const description = [summary.description, summary.extract]
    .filter((part): part is string => typeof part === 'string' && !!part.trim())
    .join(' ')
    .slice(0, 2000);
  if (!description || !descriptionLooksLikeArtist(description)) return null;
  const source = summary.thumbnail?.source;
  if (typeof source !== 'string') return null;
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'upload.wikimedia.org') return null;
  if (!url.pathname.startsWith('/wikipedia/') || url.username || url.password || url.port)
    return null;
  return { artist, title, imageUrl: url.href, provider: 'Wikipedia' };
}

/** Wikipedias to try, localized first. */
export function wikiLanguages(lang?: string): string[] {
  const local = (lang ?? '').trim().toLowerCase().split('-')[0];
  return local === 'es' ? ['es', 'en'] : ['en', 'es'];
}
