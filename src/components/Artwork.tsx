import { memo } from 'react';
import { availableArtwork, useOnlineFeatures } from '../ui/network';
import { Music2 } from './Glyphs';
import type { Track } from '../domain/types';

export const Artwork = memo(function Artwork({
  track,
  className = '',
}: {
  track?: Pick<Track, 'artwork' | 'album' | 'title'>;
  className?: string;
}) {
  const artwork = availableArtwork(track?.artwork, useOnlineFeatures());
  return (
    <div className={`artwork ${className}`} aria-hidden="true">
      {artwork ? (
        <img src={artwork} alt="" loading="lazy" decoding="async" />
      ) : (
        <Music2 strokeWidth={1.5} />
      )}
    </div>
  );
});
