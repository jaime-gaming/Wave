import { ArtistCredits } from './ArtistCredits';
import { useState } from 'react';
import { Check, Plus, Search } from './Glyphs';
import { Modal } from './Modal';
import { ArtworkPicker } from './ArtworkPicker';
import { usePlaylistVisual } from '../hooks/usePlaylistVisual';
import { Artwork } from './Artwork';
import { filterTracks, type Playlist, type Track } from '../domain/types';
import type { PlaylistDetails } from '../domain/playlists';

import { useT } from '../i18n';
export function PlaylistDialog({
  playlist,
  onSave,
  onClose,
}: {
  playlist?: Playlist;
  onSave: (details: PlaylistDetails) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(playlist?.name ?? '');
  const [description, setDescription] = useState(playlist?.description ?? '');
  const [artwork, setArtwork] = useState(playlist?.artwork);
  const [saving, setSaving] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState('');
  const busy = saving || imageBusy;
  return (
    <Modal
      title={playlist ? t('Edit playlist') : t('Create playlist')}
      closeDisabled={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="editor-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setSaving(true);
          setError('');
          if (await onSave({ name, description, artwork })) onClose();
          else setError(t('This playlist could not be saved. Please try again.'));
          setSaving(false);
        }}
      >
        <ArtworkPicker
          value={artwork}
          onChange={setArtwork}
          onBusy={setImageBusy}
          disabled={saving}
        />
        <label className="form-field">
          {t('Playlist name')}
          <input
            autoFocus
            value={name}
            required
            maxLength={100}
            disabled={saving}
            placeholder={t('Name your playlist')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="form-field">
          {t('Description')}
          <textarea
            value={description}
            maxLength={1000}
            rows={3}
            disabled={saving}
            placeholder={t('Optional')}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="tonal-button" disabled={busy} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="submit" className="filled-button" disabled={busy || !name.trim()}>
            <Check size={19} />
            {saving ? t('Saving…') : playlist ? t('Save playlist') : t('Create playlist')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AddSongsDialog({
  playlist,
  existingIds,
  destination,
  title = 'Add songs',
  tracks,
  onAdd,
  onClose,
  onArtist,
}: {
  onArtist?: (name: string) => void;
  playlist?: Playlist;
  existingIds?: string[];
  destination?: string;
  title?: string;
  tracks: Track[];
  onAdd: (ids: string[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const available = tracks.filter(
    (track) => !(playlist?.trackIds ?? existingIds ?? []).includes(track.id),
  );
  const visible = filterTracks(available, query);
  return (
    <Modal
      title={t(title)}
      closeDisabled={saving}
      className="picker-modal"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <p className="modal-description picker-intro">
        {t('Add songs to {destination}.', {
          destination: playlist?.name ?? (destination ? t(destination) : t('your collection')),
        })}
      </p>
      <div className="search-box picker-search">
        <Search size={20} />
        <input
          aria-label={t('Search songs to add')}
          placeholder={t('Search your library')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="picker-summary">
        <span>{t('Your library')}</span>
        <span aria-live="polite">{t('{count} selected', { count: selected.size })}</span>
      </div>
      <div className="song-picker">
        {visible.map((track) => (
          <div key={track.id} className={`picker-row ${selected.has(track.id) ? 'selected' : ''}`}>
            <label className="picker-row-select">
              <input
                type="checkbox"
                aria-label={`${track.title} ${track.artist}`}
                disabled={saving}
                checked={selected.has(track.id)}
                onChange={(event) =>
                  setSelected((current) => {
                    const next = new Set(current);
                    if (event.target.checked) next.add(track.id);
                    else next.delete(track.id);
                    return next;
                  })
                }
              />
              <Artwork track={track} />
              <span className="track-info">
                <strong>{track.title}</strong>
                <span aria-hidden="true">&nbsp;</span>
              </span>
            </label>
            <ArtistCredits
              artist={track.artist}
              onArtist={
                !saving && onArtist
                  ? (name) => {
                      if (!selected.size || window.confirm(t('Leave without saving your changes?')))
                        onArtist(name);
                    }
                  : undefined
              }
              className="picker-row-artists"
            />
          </div>
        ))}
        {!visible.length && (
          <p className="picker-empty">
            {available.length
              ? t('No songs match your search.')
              : tracks.length
                ? t('All your songs are already in {destination}.', {
                    destination: playlist ? t('this playlist') : t('the queue'),
                  })
                : t('Import audio files into your library first.')}
          </p>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button className="tonal-button" disabled={saving} onClick={onClose}>
          {t('Cancel')}
        </button>
        <button
          className="filled-button"
          disabled={saving || !selected.size}
          onClick={async () => {
            setSaving(true);
            if (await onAdd([...selected])) onClose();
            else setError(t('Songs could not be added. Please try again.'));
            setSaving(false);
          }}
        >
          <Plus size={18} />
          {saving
            ? t('Adding…')
            : t(selected.size === 1 ? 'Add {count} song' : 'Add {count} songs', {
                count: selected.size,
              })}
        </button>
      </div>
    </Modal>
  );
}

export function AddToPlaylistDialog({
  track,
  playlists,
  onAdd,
  onCreate,
  onClose,
}: {
  track: Track;
  playlists: Playlist[];
  onAdd: (id: string) => Promise<boolean>;
  onCreate: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      title={t('Add to playlist')}
      closeDisabled={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p className="modal-description">
        {t('Choose a playlist for {title}.', { title: track.title })}
      </p>
      <div className="playlist-picker">
        {playlists.map((playlist) => (
          <button
            className="options-action"
            key={playlist.id}
            disabled={busy || playlist.trackIds.includes(track.id)}
            onClick={async () => {
              setBusy(true);
              if (await onAdd(playlist.id)) onClose();
              else setError(t('The song could not be added. Please try again.'));
              setBusy(false);
            }}
          >
            <PlaylistPreview playlist={playlist} />
            <span>
              {playlist.name}
              <small>
                {playlist.trackIds.includes(track.id)
                  ? t('Already added')
                  : `${playlist.trackIds.length} songs`}
              </small>
            </span>
          </button>
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="tonal-button" disabled={busy} onClick={onCreate}>
        <Plus size={19} />
        {t('Create playlist')}
      </button>
    </Modal>
  );
}

function PlaylistPreview({ playlist }: { playlist: Playlist }) {
  const visual = usePlaylistVisual(playlist);
  return <Artwork track={{ title: playlist.name, album: '', artwork: visual.artwork }} />;
}
