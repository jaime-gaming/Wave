import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { Playlist, Track } from '../domain/types';
import { availableArtwork, useOnlineFeatures } from '../ui/network';
import { playlistIcon, playlistIconTone, playlistSource } from '../domain/playlistVisual';
import { playlistCoverTiles } from '../domain/playlistMosaic';
import { useArtworkSample } from './useArtworkColor';

/**
 * A playlist's artwork and the palette it imposes on Wave's surfaces. A
 * listener's image wins for everything; otherwise the generated sleeve and
 * its palette follow the cover the playlist leads with.
 */
export function usePlaylistVisual(playlist: Playlist | undefined, tracks?: Track[]) {
  const source = playlist ? playlistSource(playlist) : 'personal';
  const online = useOnlineFeatures();
  const contentCover = useMemo(() => {
    if (!playlist || playlist.artwork || !tracks) return undefined;
    if (source === 'personal') return playlistCoverTiles(playlist, tracks, online)[0];
    const byId = new Map(tracks.map((track) => [track.id, track]));
    return playlist.trackIds
      .map((id) => availableArtwork(byId.get(id)?.artwork, online))
      .find((cover) => !!cover);
  }, [playlist, tracks, online, source]);
  const sample = useArtworkSample(playlist?.artwork ? undefined : contentCover);
  const fallback = playlistIconTone(playlist?.id ?? 'wave');
  const hue = sample ? { hue: sample.hue, saturation: sample.saturation } : fallback;
  const artwork = useMemo(
    () =>
      playlist?.artwork ??
      playlistIcon(playlist?.id ?? 'wave', playlist?.name ?? 'Wave', source, hue.hue),
    [playlist, source, hue.hue],
  );
  const palette = useMemo(
    () =>
      !playlist || playlist.artwork
        ? undefined // the caller samples the listener's image instead
        : ({
            '--art-hue': hue.hue,
            '--art-saturation': `${hue.saturation}%`,
          } as CSSProperties),
    [playlist, hue.hue, hue.saturation],
  );
  return { artwork, palette };
}
