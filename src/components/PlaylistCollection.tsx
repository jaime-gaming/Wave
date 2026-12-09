import { matchesSearch } from '../domain/musicIdentity';
import { ArrowLeft, FolderInput, ListMusic, Pencil, Plus, Trash2 } from './Glyphs';
import { motion } from 'motion/react';
import type { Playlist } from '../domain/types';
import { usePlaylistVisual } from '../hooks/usePlaylistVisual';
import { useArtworkColor } from '../hooks/useArtworkColor';
import { Artwork } from './Artwork';
import { useWaveMotion } from '../ui/motion';

import { useT } from '../i18n';
export function PlaylistCollection({
  playlists,
  query,
  onOpen,
  onCreate,
  onImport,
}: {
  playlists: Playlist[];
  query: string;
  onOpen: (id: string) => void;
  onCreate: () => void;

  onImport?: () => void;
}) {
  const t = useT();
  const visible = [...playlists]
    .filter((playlist) => matchesSearch(`${playlist.name} ${playlist.description}`, query))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <section aria-label={t('Playlists')}>
      <div className="collection-heading">
        <h2>
          {t('Your playlists')} <span>{playlists.length}</span>
        </h2>
        <div className="collection-actions">
          {onImport && (
            <button className="tonal-button" onClick={onImport}>
              <FolderInput size={19} />
              {t('Bring playlists over')}
            </button>
          )}
          <button className="filled-button" onClick={onCreate}>
            <Plus size={20} />
            {t('Create playlist')}
          </button>
        </div>
      </div>
      {visible.length ? (
        <div className="group-grid playlist-grid">
          {visible.map((playlist) => (
            <PlaylistCard key={playlist.id} playlist={playlist} onOpen={onOpen} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-symbol">
            <ListMusic size={40} />
          </div>
          <h2>{query ? t('No playlists found') : t('Your first playlist starts here')}</h2>
          <p>
            {query
              ? t('Try a different playlist name.')
              : t('Collect your songs in the order you want to hear them.')}
          </p>
        </div>
      )}
    </section>
  );
}

export function PlaylistHeader({
  playlist,
  onBack,
  onEdit,
  onAdd,
  onDelete,
}: {
  playlist: Playlist;
  onBack: () => void;
  onEdit: () => void;
  onAdd: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const visual = usePlaylistVisual(playlist),
    palette = useArtworkColor(visual.artwork);
  return (
    <section style={palette} className="playlist-detail" aria-label={t('Playlist details')}>
      <button
        className="icon-button playlist-back"
        onClick={onBack}
        aria-label={t('Back to playlists')}
      >
        <ArrowLeft size={23} />
      </button>
      <Artwork track={{ title: playlist.name, album: '', artwork: visual.artwork }} />
      <div className="playlist-detail-copy">
        <p className="playlist-kicker">
          {playlist.trackIds.length} {t(playlist.trackIds.length === 1 ? 'song' : 'songs')}
        </p>
        <h2>{playlist.name}</h2>
        {playlist.description && <p className="playlist-description">{playlist.description}</p>}
        <div className="playlist-detail-actions">
          <button className="tonal-button" onClick={onAdd}>
            <Plus size={19} />
            {t('Add songs')}
          </button>
          <button className="icon-button" onClick={onEdit} aria-label={t('Edit playlist')}>
            <Pencil size={20} />
          </button>
          <button className="icon-button" onClick={onDelete} aria-label={t('Delete playlist')}>
            <Trash2 size={20} />
          </button>
        </div>
      </div>
    </section>
  );
}

function PlaylistCard({ playlist, onOpen }: { playlist: Playlist; onOpen: (id: string) => void }) {
  const t = useT();
  const visual = usePlaylistVisual(playlist),
    animation = useWaveMotion(),
    palette = useArtworkColor(visual.artwork);
  return (
    <motion.button
      layout={animation.enabled}
      style={palette}
      className="group-card playlist-card"
      onClick={() => onOpen(playlist.id)}
      whileHover={animation.hoverEnabled ? { y: -2 } : undefined}
      whileTap={animation.enabled ? { scale: 0.97 } : undefined}
      transition={animation.spatial}
    >
      <Artwork track={{ title: playlist.name, album: '', artwork: visual.artwork }} />
      <strong>{playlist.name}</strong>
      <span>
        {playlist.trackIds.length} {t(playlist.trackIds.length === 1 ? 'song' : 'songs')}
      </span>
    </motion.button>
  );
}
