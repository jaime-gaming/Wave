import type { Track } from './types';
import { albumIsArtist } from './albumNames';

export interface AlbumGroup {
  id: string;
  name: string;
  artist: string;
  tracks: Track[];
  cover: Track;
  addedAt: number;
}
export interface ArtistGroup {
  name: string;
  tracks: Track[];
  albums: AlbumGroup[];
  duration: number;
}
export function albumKey(track: Pick<Track, 'artist' | 'album' | 'albumArtist'>): string {
  return JSON.stringify([track.albumArtist?.trim() || track.artist, track.album]);
}
export function collectAlbums(tracks: Track[]): AlbumGroup[] {
  const groups = new Map<string, AlbumGroup>();
  for (const track of tracks) {
    if (albumIsArtist(track.album, track.artist)) continue;
    const id = albumKey(track);
    const group = groups.get(id);
    if (group) {
      group.tracks.push(track);
      group.addedAt = Math.max(group.addedAt, track.addedAt);
      if (!group.cover.artwork && track.artwork) group.cover = track;
    } else
      groups.set(id, {
        id,
        name: track.album,
        artist: track.albumArtist?.trim() || track.artist,
        tracks: [track],
        cover: track,
        addedAt: track.addedAt,
      });
  }
  return [...groups.values()];
}

const COMMA_NAMES = new Set([
  'earth, wind & fire',
  'crosby, stills & nash',
  'crosby, stills, nash & young',
  'tyler, the creator',
  'marilyn manson, the beautiful people',
]);

export function artistCredits(artist: string): string[] {
  const value = artist.trim();
  if (!value) return [value];
  // Protect known names even when they occur inside a longer credit. Ambiguous
  // joiners such as “&” and “and” are deliberately left intact: they often
  // form part of a band's name.
  const protectedNames: string[] = [];
  let protectedValue = value;
  for (const name of [...COMMA_NAMES].sort((a, b) => b.length - a.length)) {
    const escaped = name
      .replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
      .replace(/\s*,\s*/gu, '\\s*,\\s*')
      .replace(/\s+/gu, '\\s+');
    protectedValue = protectedValue.replace(new RegExp(escaped, 'giu'), (match) => {
      protectedNames.push(match);
      return `\uE000${protectedNames.length - 1}\uE001`;
    });
  }
  const parts = protectedValue
    .replace(/\s*[([]\s*(?:feat(?:uring)?\.?|ft\.?)\s+([^\])]+)[\])]\s*/giu, '; $1')
    .split(/\s*(?:[;,](?![^()[\]]*[)\]])|\b(?:feat(?:uring)?\.?|ft\.?)\s+)\s*/giu)
    .map((part) =>
      part
        .replace(/\uE000(\d+)\uE001/gu, (_, index: string) => protectedNames[Number(index)])
        .trim(),
    )
    .filter(Boolean);
  const unique = parts.filter(
    (part, index) =>
      parts.findIndex((other) => other.toLocaleLowerCase() === part.toLocaleLowerCase()) === index,
  );
  return unique.length ? unique : [value];
}

export function primaryArtist(artist: string): string {
  return artistCredits(artist)[0] || artist;
}

// Case-only aliases share a presentation group; punctuation and accents remain significant.
export const artistCaseKey = (name: string) => name.trim().normalize('NFC').toLowerCase();

export function collectArtists(tracks: Track[]): ArtistGroup[] {
  const groups = new Map<string, { name: string; songs: Track[] }>();
  for (const track of tracks) {
    for (const name of artistCredits(track.artist)) {
      const key = artistCaseKey(name);
      const group = groups.get(key);
      if (group) group.songs.push(track);
      else groups.set(key, { name, songs: [track] });
    }
  }
  return [...groups]
    .map(([, { name, songs }]) => ({
      name,
      tracks: songs,
      albums: collectAlbums(songs),
      duration: songs.reduce(
        (sum, track) =>
          sum + (Number.isFinite(track.duration) && track.duration > 0 ? track.duration : 0),
        0,
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join('')
    .toLocaleUpperCase();
}
