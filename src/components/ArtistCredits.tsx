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
          {onArtist ? (
            <button
              type="button"
              className="artist-credit"
              data-artist-name={name}
              aria-label={t('Open artist {artist}', { artist: name })}
              title={name}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('[data-artist-comma]')) return;
                onArtist(name);
              }}
            >
              {name.split(/(,)/u).map((part, partIndex) =>
                part === ',' ? (
                  <span key={partIndex} data-artist-comma>
                    {part}
                  </span>
                ) : (
                  part
                ),
              )}
            </button>
          ) : (
            name
          )}
        </Fragment>
      ))}
    </span>
  );
}
