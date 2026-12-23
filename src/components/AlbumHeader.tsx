import { ArrowLeft } from './Glyphs';
import { albumDisplay } from '../domain/albumNames';
import { ArtistCredits } from './ArtistCredits';
import { Artwork } from './Artwork';
import { useT } from '../i18n';
import type { AlbumGroup } from '../domain/collections';

/**
 * The header of an album view: the cover, who made it and what it is — the
 * album-shaped counterpart to the playlist header, read-only. Spotify-shaped
 * but unmistakably Wave: oversized type on the cover-tinted surface, the
 * artist row beneath the title, no counters and no wasted space. The track
 * names are the list itself.
 */
export function AlbumHeader({
  album,
  photo,
  onArtist,
  onBack,
}: {
  album: AlbumGroup;
  /** A locally known photo for the album's lead artist, when there is one. */
  photo?: string;
  onArtist?: (name: string) => void;
  onBack: () => void;
}) {
  const t = useT();
  const display = albumDisplay(album.name);
  const name = display.name;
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
  const avatar = (Array.from(album.artist.trim())[0] ?? '?').toLocaleUpperCase();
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
          <div className="album-detail-artist-row">
            {photo ? (
              <img className="album-detail-avatar" src={photo} alt="" />
            ) : (
              <span className="album-detail-avatar album-detail-avatar-fallback" aria-hidden="true">
                {avatar}
              </span>
            )}
            <ArtistCredits
              artist={album.artist}
              onArtist={onArtist}
              className="album-detail-artist"
            />
          </div>
        </div>
      </section>
    </>
  );
}
