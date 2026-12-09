import { useMemo } from 'react';
import type { Playlist } from '../domain/types';
import { playlistIcon, playlistSource } from '../domain/playlistVisual';

/** The fallback sleeve is stable; personal playlists can display song covers instead. */
export function usePlaylistVisual(playlist: Playlist) {
  const source = playlistSource(playlist);
  const artwork = useMemo(
    () => playlist.artwork ?? playlistIcon(playlist.id, playlist.name, source),
    [playlist.artwork, playlist.id, playlist.name, source],
  );
  return { artwork };
}
