import { Fragment } from 'react';
import { artistCredits } from '../domain/collections';
import { useT } from '../i18n';

/** Display credits as a sentence, with punctuation outside the artist controls. */
export function ArtistCredits({
  artist,
  onArtist,
  className = '',
}: {
  artist: string;
  onArtist?: (name: string) => void;
  className?: string;
}) {
  const t = useT();
  return (
    <span className={`artist-credits ${className}`}>
      {artistCredits(artist).map((name, index) => (
        <Fragment key={`${name}-${index}`}>
          {index > 0 && ', '}
          {onArtist
            ? // Known artist names may themselves contain commas. Keep those commas
              // outside the controls too, while each fragment opens the same artist.
              name.split(/(,\s*)/u).map((part, partIndex) =>
                part.startsWith(',') ? (
                  <Fragment key={partIndex}>{part}</Fragment>
                ) : part ? (
                  <button
                    type="button"
                    className="artist-credit"
                    key={partIndex}
                    aria-label={t('Open artist {artist}', { artist: name })}
                    onClick={() => onArtist(name)}
                  >
                    {part}
                  </button>
                ) : null,
              )
            : name}
        </Fragment>
      ))}
    </span>
  );
}
