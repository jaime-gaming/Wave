import { albumDisplay } from '../domain/albumNames';
import { ArtistCredits } from './ArtistCredits';
import { motion } from 'motion/react';
import { Artwork } from './Artwork';
import { useWaveMotion } from '../ui/motion';
import type { AlbumGroup } from '../domain/collections';

export function AlbumCard({
  album,
  onOpen,
  onArtist,
}: {
  album: AlbumGroup;
  onOpen: (id: string) => void;
  onArtist?: (name: string) => void;
}) {
  const animation = useWaveMotion();
  const name = albumDisplay(album.name).name;
  return (
    <motion.div
      className="group-card album-card"
      data-album-id={album.id}
      initial={animation.enabled ? { opacity: 0, y: 8, scale: 0.99 } : { opacity: 1 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={animation.hoverEnabled ? { y: -2 } : undefined}
      whileTap={animation.enabled ? { scale: 0.975 } : undefined}
      transition={animation.fast}
    >
      <button
        className="album-card-open"
        aria-label={`${name} ${album.artist}`}
        onClick={() => onOpen(album.id)}
      >
        <Artwork track={album.cover} />
        <strong>{name}</strong>
      </button>
      <ArtistCredits artist={album.artist} onArtist={onArtist} />
    </motion.div>
  );
}
