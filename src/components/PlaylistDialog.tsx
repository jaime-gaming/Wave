import { useState, type KeyboardEvent } from 'react';
import { ArrowRight, Check, Plus, Search, X } from './Glyphs';
import { Modal } from './Modal';
import { ArtworkPicker } from './ArtworkPicker';
import { PlaylistArtwork } from './PlaylistArtwork';
import { rankTracks } from '../domain/searchRank';
import { Artwork } from './Artwork';
import { type Playlist, type Track } from '../domain/types';
import type { PlaylistDetails } from '../domain/playlists';

import { useT } from '../i18n';
export function PlaylistDialog({
  playlist,
  tracks,
  preselectedIds,
  onSave,
  onClose,
}: {
  playlist?: Playlist;
  /** Library tracks offered in the song picker; only used when creating. */
  tracks?: Track[];
  preselectedIds?: string[];
  onSave: (details: PlaylistDetails, trackIds: string[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  const creating = !playlist;
  const [name, setName] = useState(playlist?.name ?? '');
  const [description, setDescription] = useState(playlist?.description ?? '');
  const [artwork, setArtwork] = useState(playlist?.artwork);
  const [songQuery, setSongQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set(preselectedIds ?? []));
  const [saving, setSaving] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'details' | 'songs'>('details');
  const busy = saving || imageBusy;
  const pickerTracks = creating ? (tracks ?? []) : [];
  // The song picker is a sub-step of creating a playlist, not a separate flow.
  // It is always part of the wizard — with an empty library it shows the
  // import hint instead of the wizard silently dropping the step.
  const twoStep = creating;
  const visible = rankTracks(twoStep ? pickerTracks : [], songQuery);
  const submit = async () => {
    if (busy) return;
    setSaving(true);
    setError('');
    if (await onSave({ name, description, artwork }, twoStep ? [...selected] : [])) onClose();
    else setError(t('This playlist could not be saved. Please try again.'));
    setSaving(false);
  };
  // Enter must never submit the wizard implicitly: only the explicit submit
  // button (or Enter in the name field on the last step) saves. Anything
  // else keeps the step the user is on.
  const guardEnter = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Enter') return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') return;
    event.preventDefault();
  };
  const nameEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (twoStep && step === 'details') {
      if (name.trim()) setStep('songs');
      return;
    }
    if (!twoStep) void submit();
  };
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
        onKeyDown={guardEnter}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {twoStep && (
          <ol
            className="wizard-steps"
            aria-label={t('Step {current} of {total}', {
              current: step === 'details' ? 1 : 2,
              total: 2,
            })}
          >
            <li className={step === 'details' ? 'current' : 'done'}>
              <span className="wizard-step-dot" aria-hidden="true">
                1
              </span>
              {t('Details')}
            </li>
            <li
              className={step === 'songs' ? 'current' : ''}
              aria-current={step === 'songs' ? 'step' : undefined}
            >
              <span className="wizard-step-dot" aria-hidden="true">
                2
              </span>
              {t('Add songs')}
              {selected.size > 0 && (
                <span className="wizard-step-count" aria-hidden="true">
                  {selected.size}
                </span>
              )}
            </li>
          </ol>
        )}
        {(!twoStep || step === 'details') && (
          <>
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
                onKeyDown={nameEnter}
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
          </>
        )}
        {twoStep && step === 'songs' && (
          <fieldset className="playlist-song-picker" disabled={saving}>
            <legend>
              {t('Add songs')} <span className="playlist-song-picker-hint">{t('Optional')}</span>
            </legend>
            <div className="search-box picker-search playlist-song-picker-search">
              <Search size={20} />
              <input
                aria-label={t('Search songs to add')}
                placeholder={t('Search your library')}
                value={songQuery}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault();
                }}
                onChange={(event) => setSongQuery(event.target.value)}
              />
              {songQuery && (
                <button
                  type="button"
                  className="icon-button picker-clear"
                  aria-label={t('Clear search')}
                  onClick={() => setSongQuery('')}
                >
                  <X size={18} />
                </button>
              )}
            </div>
            <div className="picker-summary playlist-song-picker-summary">
              <span>{t('Your library')}</span>
              <span aria-live="polite">{t('{count} selected', { count: selected.size })}</span>
            </div>
            <div className="song-picker playlist-song-picker-list">
              {visible.map((track) => (
                <label
                  key={track.id}
                  className={`picker-row picker-row-select ${selected.has(track.id) ? 'selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    aria-label={`${track.title} ${track.artist}`}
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
                    <span>
                      {track.artist}
                      {track.album ? ` · ${track.album}` : ''}
                    </span>
                  </span>
                </label>
              ))}
              {!visible.length && (
                <p className="picker-empty">
                  {songQuery
                    ? t('No songs match your search.')
                    : t('Import audio files into your library first.')}
                </p>
              )}
            </div>
          </fieldset>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {twoStep && step === 'songs' ? (
            <button
              type="button"
              className="tonal-button"
              disabled={busy}
              onClick={() => setStep('details')}
            >
              {t('Back')}
            </button>
          ) : (
            <button type="button" className="tonal-button" disabled={busy} onClick={onClose}>
              {t('Cancel')}
            </button>
          )}
          {/* Both actions stay mounted and toggle visibility instead of replacing
              each other at the same position during the click that swaps the step. */}
          <button
            type="button"
            className="filled-button"
            hidden={!twoStep || step !== 'details'}
            disabled={busy || !name.trim()}
            onClick={() => setStep('songs')}
          >
            {t('Continue')}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button
            type="submit"
            className="filled-button"
            hidden={twoStep && step === 'details'}
            disabled={busy || !name.trim()}
          >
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
}: {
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
  const visible = rankTracks(available, query);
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
        {query && (
          <button
            type="button"
            className="icon-button picker-clear"
            aria-label={t('Clear search')}
            onClick={() => setQuery('')}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <div className="picker-summary">
        <span>{t('Your library')}</span>
        <span aria-live="polite">{t('{count} selected', { count: selected.size })}</span>
      </div>
      <div className="song-picker">
        {visible.map((track) => (
          <label
            key={track.id}
            className={`picker-row picker-row-select ${selected.has(track.id) ? 'selected' : ''}`}
          >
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
              <span>
                {track.artist}
                {track.album ? ` · ${track.album}` : ''}
              </span>
            </span>
          </label>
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
  tracks,
  onAdd,
  onCreate,
  onClose,
}: {
  track: Track;
  playlists: Playlist[];
  tracks: Track[];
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
            <PlaylistArtwork playlist={playlist} tracks={tracks} />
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
