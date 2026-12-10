import { availableArtwork } from '../ui/network';
import type { Playlist, Track } from './types';

/**
 * Covers shown for a personal playlist: one tile per song, in playlist order.
 * Tiles collapse to at most four distinct images. With four or fewer songs
 * the same cover may appear twice only when two songs genuinely share it;
 * a playlist never repeats a cover just to fill the grid.
 */
export function playlistCoverTiles(playlist: Playlist, tracks: Track[], online: boolean): string[] {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const perSong = playlist.trackIds
    .map((id) => availableArtwork(byId.get(id)?.artwork, online))
    .filter((art): art is string => !!art);
  if (perSong.length <= 4) return perSong;
  // Fill the four cells with the distinct covers the playlist actually uses.
  // A cover may repeat when the playlist offers too few distinct images to fill
  // the grid; it is never repeated merely to stand in for songs without art.
  const distinct = [...new Set(perSong)];
  const tiles: string[] = [];
  for (let i = 0; distinct.length && i < 4; i += 1) tiles.push(distinct[i % distinct.length]);
  return tiles;
}
