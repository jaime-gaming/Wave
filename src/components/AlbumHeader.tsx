import { ArrowLeft, Music2 } from './Glyphs';
import { albumDisplay } from '../domain/albumNames';
import { ArtistCredits } from './ArtistCredits';
import { Artwork } from './Artwork';
import { formatTime } from '../domain/types';
import { useT } from '../i18n';
import type { AlbumGroup } from '../domain/collections';

/**
 * The header of an album view: who made it, what it is and how much of it
 * there is — the album-shaped counterpart to the playlist header, read-only
 * (albums belong to their tracks, not to the listener).
 */
export function AlbumHeader({
  album,
  onArtist,
  onBack,
}: {
  album: AlbumGroup;
  onArtist?: (name: string) => void;
  onBack: () => void;
}) {
  const t = useT();
  const display = albumDisplay(album.name);
  const name = display.name;
  const duration = album.tracks.reduce(
    (sum, track) =>
      sum + (Number.isFinite(track.duration) && track.duration > 0 ? track.duration : 0),
    0,
  );
  const years = album.tracks
    .map((track) => track.year)
    .filter((year): year is number => typeof year === 'number' && Number.isFinite(year));
  const year = years.length
    ? [
        ...years.reduce(
          (counts, value) => counts.set(value, (counts.get(value) ?? 0) + 1),
          new Map<number, number>(),
        ),
      ].sort((a, b) => b[1] - a[1])[0][0]
    : undefined;
  const count = album.tracks.length;
  return (
    <>
      <button className="text-button collection-back" onClick={onBack}>
        <ArrowLeft size={20} />
        {t('Back to albums')}
      </button>
      <section className="album-detail" aria-label={t('Album details')}>
        <Artwork track={album.cover} className="album-detail-cover" />
        <div className="album-detail-copy">
          <p className="album-kicker">
            {display.single ? t('Single') : t('Album')}
            {year ? ` · ${year}` : ''}
          </p>
          <h2>{name}</h2>
          <ArtistCredits
            artist={album.artist}
            onArtist={onArtist}
            className="album-detail-artist"
          />
          <div className="album-stats">
            <span>
              <Music2 size={17} aria-hidden="true" />
              {count} {t(count === 1 ? 'song' : 'songs')}
            </span>
            {duration > 0 && (
              <span>
                {formatTime(duration)} {t('in total')}
              </span>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
