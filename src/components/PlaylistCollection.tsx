import { matchesSearch } from '../domain/musicIdentity';
import { ArrowLeft, FolderInput, ListMusic, Pencil, Plus, Trash2 } from './Glyphs';
import { motion } from 'motion/react';
import { useState } from 'react';
import { ArtworkPicker } from './ArtworkPicker';
import type { PlaylistDetails } from '../domain/playlists';
import { playlistSource } from '../domain/playlistVisual';
import { PlayingIndicator } from './PlayingIndicator';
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
  activePlaylistId,
  playing = false,
}: {
  activePlaylistId?: string;
  playing?: boolean;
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
            <PlaylistCard
              key={playlist.id}
              playlist={playlist}
              onOpen={onOpen}
              active={playing && activePlaylistId === playlist.id}
            />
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
  onSave,
  onAdd,
  onDelete,
}: {
  playlist: Playlist;
  onBack: () => void;
  onSave: (details: PlaylistDetails) => Promise<boolean>;
  onAdd: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description);
  const [artwork, setArtwork] = useState(playlist.artwork);
  const [saving, setSaving] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState('');
  const startEditing = () => {
    setName(playlist.name);
    setDescription(playlist.description);
    setArtwork(playlist.artwork);
    setError('');
    setEditing(true);
  };
  const visual = usePlaylistVisual(playlist),
    palette = useArtworkColor(visual.artwork);
  return (
    <section
      style={palette}
      data-playlist-id={playlist.id}
      className="playlist-detail"
      aria-label={t('Playlist details')}
    >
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
        {editing ? (
          <form
            className="playlist-inline-editor"
            onSubmit={async (event) => {
              event.preventDefault();
              if (saving || imageBusy || !name.trim()) return;
              setSaving(true);
              setError('');
              try {
                if (await onSave({ name, description, artwork, source: playlistSource(playlist) }))
                  setEditing(false);
                else setError(t('This playlist could not be saved. Please try again.'));
              } catch {
                setError(t('This playlist could not be saved. Please try again.'));
              } finally {
                setSaving(false);
              }
            }}
          >
            <label className="sr-only" htmlFor="playlist-inline-name">
              {t('Playlist name')}
            </label>
            <input
              id="playlist-inline-name"
              autoFocus
              required
              maxLength={100}
              value={name}
              disabled={saving}
              onChange={(e) => setName(e.target.value)}
            />
            <label className="sr-only" htmlFor="playlist-inline-description">
              {t('Description')}
            </label>
            <textarea
              id="playlist-inline-description"
              rows={2}
              maxLength={1000}
              value={description}
              placeholder={t('Description')}
              disabled={saving}
              onChange={(e) => setDescription(e.target.value)}
            />
            <ArtworkPicker
              value={artwork}
              onChange={setArtwork}
              onBusy={setImageBusy}
              disabled={saving}
            />
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="playlist-detail-actions">
              <button
                type="button"
                className="tonal-button"
                disabled={saving || imageBusy}
                onClick={() => setEditing(false)}
              >
                {t('Cancel')}
              </button>
              <button
                type="submit"
                className="filled-button"
                disabled={saving || imageBusy || !name.trim()}
              >
                {saving ? t('Saving…') : t('Save playlist')}
              </button>
            </div>
          </form>
        ) : (
          <>
            <h2>{playlist.name}</h2>
            {playlist.description && <p className="playlist-description">{playlist.description}</p>}
            <div className="playlist-detail-actions">
              <button className="tonal-button" onClick={onAdd}>
                <Plus size={19} />
                {t('Add songs')}
              </button>
              <button
                className="icon-button"
                onClick={startEditing}
                aria-label={t('Edit playlist')}
              >
                <Pencil size={20} />
              </button>
              <button className="icon-button" onClick={onDelete} aria-label={t('Delete playlist')}>
                <Trash2 size={20} />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function PlaylistCard({
  playlist,
  onOpen,
  active,
}: {
  playlist: Playlist;
  onOpen: (id: string) => void;
  active: boolean;
}) {
  const t = useT();
  const visual = usePlaylistVisual(playlist),
    animation = useWaveMotion(),
    palette = useArtworkColor(visual.artwork);
  return (
    <motion.button
      layout={animation.enabled}
      style={palette}
      className="group-card playlist-card"
      data-playlist-id={playlist.id}
      aria-label={`${playlist.name} ${playlist.trackIds.length} ${t(playlist.trackIds.length === 1 ? 'song' : 'songs')}${active ? ` · ${t('Playing')}` : ''}`}
      onClick={() => onOpen(playlist.id)}
      whileHover={animation.hoverEnabled ? { y: -2 } : undefined}
      whileTap={animation.enabled ? { scale: 0.97 } : undefined}
      transition={animation.spatial}
    >
      <Artwork track={{ title: playlist.name, album: '', artwork: visual.artwork }} />
      <strong>
        {playlist.name}{' '}
        {active && (
          <span className="playlist-card-playing" title={t('Playing')}>
            <PlayingIndicator />
          </span>
        )}
      </strong>
      <span>
        {playlist.trackIds.length} {t(playlist.trackIds.length === 1 ? 'song' : 'songs')}
      </span>
    </motion.button>
  );
}
