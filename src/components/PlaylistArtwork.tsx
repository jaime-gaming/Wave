import type { Playlist, Track } from '../domain/types';
import { playlistSource } from '../domain/playlistVisual';
import { usePlaylistVisual } from '../hooks/usePlaylistVisual';
import { useOnlineFeatures } from '../ui/network';
import { playlistCoverTiles } from '../domain/playlistMosaic';
import { Artwork } from './Artwork';

/**
 * A listener's image wins; personal playlists otherwise divide their square
 * equally among the songs' covers (never repeating a cover just to fill it);
 * automatic Wave playlists use the generated sleeve.
 */
export function PlaylistArtwork({ playlist, tracks }: { playlist: Playlist; tracks: Track[] }) {
  const visual = usePlaylistVisual(playlist, tracks);
  const online = useOnlineFeatures();
  const covers = playlistCoverTiles(playlist, tracks, online);
  if (playlist.artwork || playlistSource(playlist) !== 'personal' || covers.length === 0) {
    return <Artwork track={{ title: playlist.name, album: '', artwork: visual.artwork }} />;
  }
  return (
    <div className="artwork playlist-mosaic" data-count={covers.length} aria-hidden="true">
      {covers.map((source, index) => (
        <img key={index} src={source} alt="" loading="lazy" decoding="async" />
      ))}
    </div>
  );
}
