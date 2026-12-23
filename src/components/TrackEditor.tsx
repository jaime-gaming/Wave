import { AudioTrimEditor } from './AudioTrimEditor';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { RotateCcw, Save, Search, SlidersHorizontal, AudioLines } from './Glyphs';
import { formatTime, type Track, type TrackMetadata } from '../domain/types';
import { artistCaseKey, artistCredits } from '../domain/collections';
import { AlbumArtistsField, type AlbumArtistSuggestion } from './AlbumArtistsField';
import { ArtistSuggestField } from './ArtistSuggestField';
import { catalogueQuery, scoreRelease, type CatalogueRelease } from '../domain/catalogue';
import { downloadCover, preferredCountry, searchCatalogue } from '../services/catalogue';
import { searchDeezer, searchMusicBrainz } from '../services/musicBrainz';
import { readArtwork } from '../data/artwork';
import { useOnline } from '../ui/network';
import { Modal } from './Modal';
import { ArtworkPicker } from './ArtworkPicker';
import { ClipSection } from './ClipSection';

import { useT } from '../i18n';
export function TrackEditor({
  track,
  tracks,
  onClose,
  onSave,
  onRestore,
  onRestoreSilence,
  onTrim,
  onPreview,
  previewVolume,
  onBalance,
  balanceSupported = true,
  artistPhotos,
  onCreateArtist,
}: {
  onPreview?: () => void;
  onBalance?: () => void;
  balanceSupported?: boolean;
  previewVolume?: number;
  onTrim?: (bounds: { start: number; end: number }) => Promise<void>;
  track: Track;
  /** The library, used to suggest the artists it already knows. */
  tracks?: Track[];
  /** Locally known profile photos by artist name (or its case-insensitive key). */
  artistPhotos?: Map<string, string | undefined>;
  /** Creates a local artist profile for a name the library does not know yet. */
  onCreateArtist?: (name: string) => void | Promise<void>;
  onClose: () => void;
  onSave: (id: string, metadata: TrackMetadata) => Promise<boolean>;
  onRestore: (id: string) => Promise<boolean>;

  onRestoreSilence?: (id: string) => Promise<void>;
}) {
  const t = useT();
  const online = useOnline();
  const [metadata, setMetadata] = useState<TrackMetadata>({
    title: track.title,
    artist: track.artist,
    album: track.album,
    albumArtist: track.albumArtist,
    artwork: track.artwork,
  });
  const albumArtistFieldId = useId();
  const artistFieldId = useId();
  const artistSuggestions = useMemo<AlbumArtistSuggestion[]>(() => {
    if (!tracks) return [];
    const byKey = new Map<string, AlbumArtistSuggestion>();
    for (const song of tracks) {
      for (const credit of artistCredits(song.artist)) {
        const name = credit.trim();
        if (!name) continue;
        const key = artistCaseKey(name);
        if (!byKey.has(key)) {
          byKey.set(key, {
            name,
            photo:
              artistPhotos?.get(key) ??
              artistPhotos?.get(name) ??
              artistPhotos?.get(name.toLocaleLowerCase()),
          });
        }
      }
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [tracks, artistPhotos]);
  const albumArtistSuggestions = useMemo<AlbumArtistSuggestion[]>(() => {
    if (!tracks) return [];
    const album = metadata.album.trim().toLocaleLowerCase();
    if (!album) return [];
    const names = new Map<string, string>();
    for (const song of tracks) {
      if (song.album.trim().toLocaleLowerCase() !== album) continue;
      for (const credit of artistCredits(song.artist)) {
        if (!credit.trim()) continue;
        const key = artistCaseKey(credit);
        if (!names.has(key)) names.set(key, credit);
      }
    }
    return [...names.values()]
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({
        name,
        photo:
          artistPhotos?.get(artistCaseKey(name)) ??
          artistPhotos?.get(name) ??
          artistPhotos?.get(name.trim().toLocaleLowerCase()),
      }));
  }, [tracks, metadata.album, artistPhotos]);
  const [trimming, setTrimming] = useState(false);
  const [balanceRequested, setBalanceRequested] = useState(false);
  const [bounds, setBounds] = useState<{ start: number; end: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState('');
  const [matchingOpen, setMatchingOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState(() => catalogueQuery(track));
  const [searching, setSearching] = useState(false);
  const catalogueRequest = useRef<AbortController | null>(null);
  useEffect(() => () => catalogueRequest.current?.abort(), []);
  const [matches, setMatches] = useState<Array<{ release: CatalogueRelease; score: number }>>([]);
  const [searchNote, setSearchNote] = useState('');
  const [applyingCover, setApplyingCover] = useState(false);
  const busy = saving || imageBusy || applyingCover;
  const balanceEligible =
    balanceSupported &&
    track.duration > 0 &&
    track.duration <= 600 &&
    !!track.blob &&
    track.blob.size <= 48 * 1024 * 1024;

  const runCatalogueSearch = async (termOverride?: string) => {
    const query = (termOverride ?? searchTerm).trim();
    if (!query || searching || !online) return;
    const controller = new AbortController();
    catalogueRequest.current = controller;
    setSearching(true);
    setMatches([]);
    setSearchNote('');
    const previewTrack: Track = {
      ...track,
      title: metadata.title,
      artist: metadata.artist,
      album: metadata.album,
    };
    let results: CatalogueRelease[] = [];
    const add = (releases: CatalogueRelease[]) => {
      if (controller.signal.aborted) return;
      results = [...results, ...releases];
      setMatches(
        results
          .map((release) => ({ release, score: scoreRelease(previewTrack, release) }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 9),
      );
    };
    await Promise.allSettled([
      searchCatalogue(query, { country: preferredCountry(), signal: controller.signal }).then(
        (releases) =>
          add(releases.map((release) => ({ ...release, provider: 'Apple Music' as const }))),
      ),
      searchMusicBrainz(query, controller.signal).then(add),
      searchDeezer(query, controller.signal).then(add),
    ]);
    if (controller.signal.aborted) return;
    catalogueRequest.current = null;
    if (!results.length)
      setSearchNote(t('No matching releases found. Try adjusting the artist or title.'));
    setSearching(false);
  };

  const applyMatch = async (release: CatalogueRelease) => {
    catalogueRequest.current?.abort();
    catalogueRequest.current = null;
    setSearching(false);
    setMetadata((current) => ({
      ...current,
      title: release.title || current.title,
      artist: release.artist || current.artist,
      album: release.album || current.album,
    }));
    if (release.artworkUrl) {
      setApplyingCover(true);
      try {
        const file = await downloadCover(release.artworkUrl);
        if (file) {
          const artwork = await readArtwork(file);
          setMetadata((current) => ({ ...current, artwork }));
        }
      } catch {
      } finally {
        setApplyingCover(false);
      }
    }
    setMatchingOpen(false);
  };
  return (
    <Modal
      title={trimming ? 'Trim audio' : t('Edit song')}
      closeDisabled={busy}
      className="editor-modal"
      onClose={() => {
        if (!busy) {
          catalogueRequest.current?.abort();
          onClose();
        }
      }}
    >
      {!trimming && (
        <p className="modal-description">
          Changes apply to your Wave library. Your original audio file stays unchanged.
        </p>
      )}
      <form
        className="editor-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setSaving(true);
          setError('');
          if (await onSave(track.id, metadata)) {
            if (bounds) await onTrim?.(bounds);
            onClose();
          } else setError(t('Changes could not be saved. Please try again.'));
          setSaving(false);
        }}
      >
        {trimming ? (
          <>
            <AudioTrimEditor
              track={track}
              value={bounds}
              onChange={setBounds}
              onPreview={onPreview}
              volume={previewVolume}
            />
            <button type="button" className="tonal-button" onClick={() => setTrimming(false)}>
              ← Back to song details
            </button>
          </>
        ) : (
          <>
            <ArtworkPicker
              value={metadata.artwork}
              disabled={busy}
              onChange={(artwork) => setMetadata((current) => ({ ...current, artwork }))}
              onBusy={setImageBusy}
            />
            <label className="form-field" key="title">
              Title
              <input
                value={metadata.title}
                required
                maxLength={200}
                disabled={busy}
                onChange={(event) =>
                  setMetadata((current) => ({ ...current, title: event.target.value }))
                }
              />
            </label>
            <div className="form-field artist-field-wrapper">
              <span id={`${artistFieldId}-label`}>{t('Artist')}</span>
              <ArtistSuggestField
                id={artistFieldId}
                labelledBy={`${artistFieldId}-label`}
                value={metadata.artist}
                suggestions={artistSuggestions}
                disabled={busy}
                onChange={(artist) => setMetadata((current) => ({ ...current, artist }))}
                onCreateArtist={onCreateArtist}
              />
            </div>
            <label className="form-field" key="album">
              Album
              <input
                value={metadata.album}
                maxLength={200}
                disabled={busy}
                onChange={(event) =>
                  setMetadata((current) => ({ ...current, album: event.target.value }))
                }
              />
            </label>
            <div className="form-field album-artists-field-wrapper">
              <span id={`${albumArtistFieldId}-label`}>{t('Album artist (optional)')}</span>
              <AlbumArtistsField
                id={albumArtistFieldId}
                value={metadata.albumArtist ?? ''}
                suggestions={albumArtistSuggestions}
                disabled={busy}
                onChange={(albumArtist) => setMetadata((current) => ({ ...current, albumArtist }))}
              />
              <small>
                {t('Use the same album artist for songs by different artists on the same album.')}
              </small>
            </div>
            <div className="metadata-matcher">
              <button
                type="button"
                className="editor-submenu-button"
                disabled={busy || !online}
                onClick={() => {
                  const nextOpen = !matchingOpen;
                  setMatchingOpen(nextOpen);
                  if (!nextOpen) {
                    catalogueRequest.current?.abort();
                    catalogueRequest.current = null;
                    setSearching(false);
                  }
                  if (nextOpen && !matches.length) {
                    const nextTerm = catalogueQuery({
                      ...track,
                      title: metadata.title,
                      artist: metadata.artist,
                    });
                    setSearchTerm(nextTerm);
                    void runCatalogueSearch(nextTerm);
                  }
                }}
              >
                <span>
                  <strong>{t(online ? 'Find song details' : 'Waiting for a connection')}</strong>
                  <small>
                    {t('Search Apple Music, MusicBrainz and Deezer using the song details.')}
                  </small>
                </span>
                <Search size={18} aria-hidden="true" />
              </button>
              {matchingOpen && (
                <div className="metadata-matcher-panel">
                  <div className="metadata-matcher-bar">
                    <input
                      type="search"
                      value={searchTerm}
                      placeholder={t('Artist and song title')}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void runCatalogueSearch();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="tonal-button"
                      disabled={searching || !searchTerm.trim() || !online}
                      onClick={() => void runCatalogueSearch()}
                    >
                      {searching ? t('Searching…') : t('Search')}
                    </button>
                  </div>
                  {searching && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        catalogueRequest.current?.abort();
                        catalogueRequest.current = null;
                        setSearching(false);
                        setSearchNote(t('Search canceled. Results already found are kept.'));
                      }}
                    >
                      {t('Cancel search')}
                    </button>
                  )}
                  {searchNote && (
                    <p className="metadata-matcher-note" role="status">
                      {searchNote}
                    </p>
                  )}
                  {!!matches.length && (
                    <div className="metadata-matcher-list">
                      {matches.map(({ release, score }, index) => {
                        const delta =
                          track.duration > 0 && release.duration
                            ? Math.abs(release.duration - track.duration)
                            : null;
                        const aligned = delta !== null && delta <= 4;
                        return (
                          <button
                            key={`${release.title}-${release.artist}-${index}`}
                            type="button"
                            className="metadata-match-row"
                            disabled={busy}
                            onClick={() => void applyMatch(release)}
                          >
                            {online && release.artworkUrl && (
                              <img src={release.artworkUrl} alt="" loading="lazy" />
                            )}
                            <span className="metadata-match-info">
                              <strong>{release.title}</strong>
                              <small>
                                {release.artist}
                                {release.provider ? ` · ${release.provider}` : ''}
                                {release.album ? ` · ${release.album}` : ''}
                                {release.year ? ` (${release.year})` : ''}
                              </small>
                            </span>
                            <span className="metadata-match-meta">
                              {release.duration ? formatTime(release.duration) : ''}
                              {aligned && (
                                <em className="metadata-match-badge">{t('Similar duration')}</em>
                              )}
                              {!aligned && score >= 0.72 && (
                                <em className="metadata-match-badge">{t('Close match')}</em>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
            {onBalance && (
              <button
                type="button"
                className="editor-submenu-button"
                disabled={busy || !balanceEligible || balanceRequested}
                onClick={() => {
                  onBalance();
                  setBalanceRequested(true);
                }}
              >
                <span>
                  <strong>
                    {balanceRequested ? t('Added to the queue') : t('Balance this song')}
                  </strong>
                  <small>
                    {balanceRequested
                      ? t('Wave will try when ready.')
                      : balanceEligible
                        ? t('Make this song sound more even')
                        : t('Not available for this song')}
                  </small>
                </span>
                <SlidersHorizontal size={18} aria-hidden="true" />
              </button>
            )}
            <ClipSection track={track} />
            {track.blob && (
              <button
                type="button"
                className="editor-submenu-button"
                onClick={() => setTrimming(true)}
              >
                <span>
                  <strong>Trim audio</strong>
                  <small>Shape the beginning and ending</small>
                </span>
                <AudioLines size={18} aria-hidden="true" />
              </button>
            )}
            {}
            {track.trim && (
              <button
                type="button"
                className="text-button silence-editor-restore"
                disabled={busy}
                onClick={async () => {
                  setSaving(true);
                  await onRestoreSilence?.(track.id);
                  setSaving(false);
                }}
              >
                <RotateCcw size={18} />
                Play the whole file again
              </button>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {track.originalMetadata && (
              <button
                type="button"
                className="text-button restore-metadata"
                disabled={busy}
                onClick={async () => {
                  setSaving(true);
                  if (await onRestore(track.id)) onClose();
                  else setError(t('Original information could not be restored.'));
                  setSaving(false);
                }}
              >
                <RotateCcw size={18} />
                Restore original information and cover
              </button>
            )}
          </>
        )}
        <div className="modal-actions">
          <button type="button" className="tonal-button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="filled-button" disabled={busy || !metadata.title.trim()}>
            <Save size={18} />
            {saving ? t('Saving…') : t('Save changes')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
