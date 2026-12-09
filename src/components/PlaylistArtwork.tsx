import type { Playlist, Track } from '../domain/types';
import { playlistSource } from '../domain/playlistVisual';
import { usePlaylistVisual } from '../hooks/usePlaylistVisual';
import { availableArtwork, useOnlineFeatures } from '../ui/network';
import { Artwork } from './Artwork';

/** Personal collections use the first four distinct available song covers; custom covers win. */
export function PlaylistArtwork({ playlist, tracks }: { playlist: Playlist; tracks: Track[] }) {
  const visual = usePlaylistVisual(playlist);
  const online = useOnlineFeatures();
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const covers = [
    ...new Set(
      playlist.trackIds.flatMap((id) => {
        const artwork = availableArtwork(byId.get(id)?.artwork, online);
        return artwork ? [artwork] : [];
      }),
    ),
  ].slice(0, 4);
  if (playlist.artwork || playlistSource(playlist) !== 'personal' || !covers.length) {
    return <Artwork track={{ title: playlist.name, album: '', artwork: visual.artwork }} />;
  }
  return (
    <div className="artwork playlist-mosaic" aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => (
        <img key={i} src={covers[i % covers.length]} alt="" loading="lazy" decoding="async" />
      ))}
    </div>
  );
}
