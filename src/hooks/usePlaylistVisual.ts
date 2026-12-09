import { useMemo } from 'react';
import type { Playlist } from '../domain/types';
import { playlistIcon } from '../domain/playlistVisual';

/** Covers are independent of track artwork and never change as songs are edited. */
export function usePlaylistVisual(playlist: Playlist) {
  const artwork = useMemo(
    () => playlist.artwork ?? playlistIcon(playlist.id, playlist.name),
    [playlist.artwork, playlist.id, playlist.name],
  );
  return { artwork };
}
