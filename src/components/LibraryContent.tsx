import { albumDisplay } from '../domain/albumNames';
import { ArtistCredits } from './ArtistCredits';
import { PlayerActionButton } from './PlayerActionButton';
import { memo } from 'react';
import { collectAlbums, artistCredits } from '../domain/collections';
import { AlbumCard } from './CollectionCard';
import { AlbumHeader } from './AlbumHeader';
import { AnimatePresence } from 'motion/react';
import { AnimatedListItem } from './AnimatedListItem';
import { useIncrementalRows } from '../hooks/useIncrementalRows';
import { PlayingIndicator } from './PlayingIndicator';
import {
  AudioLines,
  ArrowLeft,
  Albums,
  FolderOpen,
  Heart,
  MoreVertical,
  Music2,
  Play,
  Plus,
  Search,
  YouTube,
} from './Glyphs';
import { Artwork } from './Artwork';
import { EmptyState } from './EmptyState';
import { formatTime, type LibraryView, type Track } from '../domain/types';
import { isYouTubeTrack } from '../domain/youtubeTrack';
import { useOnline } from '../ui/network';

import { useT } from '../i18n';
export const LibraryContent = memo(function LibraryContent({
  loading,
  tracks,
  total,
  view,
  query,
  group,
  onGroup,
  onClearSearch,
  onAdd,
  busy,
  currentId,
  playing,
  onPlay,
  onFavorite,
  onMore,
  onArtist,
  onAlbum,
  hideGroupHeader = false,
}: {
  onArtist?: (name: string) => void;
  onAlbum?: (track: Track) => void;
  hideGroupHeader?: boolean;
  loading: boolean;
  tracks: Track[];
  total: number;
  view: LibraryView;
  query: string;
  group: string | null;
  onGroup: (group: string | null) => void;
  onClearSearch: () => void;
  onAdd: () => void;
  busy: boolean;
  currentId?: string;
  playing: boolean;
  onPlay: (tracks: Track[], id: string) => void;
  onFavorite: (track: Track) => void;
  onMore: (track: Track) => void;
}) {
  const t = useT();
  const online = useOnline();
  const grouped = (view === 'albums' || view === 'artists') && !group;

  const rows = useIncrementalRows(tracks.length);
  const groups = new Map<string, Track[]>();
  if (grouped && view === 'artists')
    for (const track of tracks) {
      for (const key of artistCredits(track.artist)) {
        const songs = groups.get(key);
        if (songs) songs.push(track);
        else groups.set(key, [track]);
      }
    }
  if (loading)
    return (
      <div className="empty-state">
        <AudioLines className="loading-icon" size={32} />
        <h2>{t('Loading library')}</h2>
      </div>
    );
  if (!total && view !== 'playlists')
    return (
      <EmptyState
        icon={<FolderOpen size={42} strokeWidth={1.4} />}
        title={t('No songs yet')}
        description={t('Import your own files, or add a song from YouTube by link.')}
        hint={t('MP3, WAV, M4A, OGG and FLAC')}
        actions={
          <button className="filled-button" disabled={busy} onClick={onAdd}>
            <Plus size={20} />
            {t('Add music')}
          </button>
        }
      />
    );
  if (!tracks.length)
    return (
      <EmptyState
        announce={Boolean(query)}
        icon={
          query ? (
            <Search size={38} />
          ) : view === 'favorites' ? (
            <Heart size={38} />
          ) : (
            <Music2 size={38} />
          )
        }
        title={
          query
            ? t('No tracks found.')
            : view === 'favorites'
              ? t('No favorites yet')
              : view === 'playlists'
                ? t('This playlist is empty')
                : t('No songs in this collection')
        }
        description={
          query
            ? t('Try a different title, artist, or album.')
            : view === 'playlists'
              ? t('Use Add songs to build this playlist.')
              : view === 'favorites'
                ? t('Use the heart on a song to add it here.')
                : t('Choose another collection or add music to your library.')
        }
        actions={
          query ? (
            <button className="tonal-button" onClick={onClearSearch}>
              {t('Clear search')}
            </button>
          ) : undefined
        }
      />
    );
  return (
    <>
      {view === 'albums' &&
        group &&
        !hideGroupHeader &&
        (() => {
          const albumGroup = collectAlbums(tracks)[0];
          return albumGroup ? (
            <AlbumHeader album={albumGroup} onArtist={onArtist} onBack={() => onGroup(null)} />
          ) : null;
        })()}
      {view !== 'albums' && group && !hideGroupHeader && (
        <div className="group-heading">
          <button
            className="icon-button"
            onClick={() => onGroup(null)}
            aria-label={t('Back to {view}', { view: t(view) })}
          >
            <ArrowLeft size={22} />
          </button>
          <div>
            <h2>{group}</h2>
            <p>
              {tracks.length} {t(tracks.length === 1 ? 'song' : 'songs')}
            </p>
          </div>
        </div>
      )}
      {grouped ? (
        <div className={`group-grid ${view === 'artists' ? 'artist-grid' : ''}`}>
          {view === 'albums'
            ? collectAlbums(tracks).map((album) => (
                <AlbumCard key={album.id} album={album} onOpen={onGroup} onArtist={onArtist} />
              ))
            : [...groups].map(([name, songs]) => (
                <button
                  className="group-card"
                  key={name}
                  onClick={() => onGroup(name)}
                  aria-label={`${name} · ${songs.length} ${t(songs.length === 1 ? 'song' : 'songs')}`}
                >
                  <Artwork track={songs[0]} />
                  <strong>{name}</strong>
                  <span>
                    {songs.length} {t(songs.length === 1 ? 'song' : 'songs')}
                  </span>
                </button>
              ))}
        </div>
      ) : (
        <>
          <div className="song-list-heading">
            <span /> <span>{t('Song')}</span>
            <span>{t('Album')}</span>
            <span>{t('Duration')}</span>
            <span />
          </div>
          {}
          <ol
            className="song-list"
            data-virtual={tracks.length > 40 ? 'true' : undefined}
            data-count={tracks.length}
          >
            <AnimatePresence initial={false}>
              {tracks.slice(0, rows.limit).map((track, index) => {
                const offlineTrack = !online && isYouTubeTrack(track);
                return (
                  <AnimatedListItem
                    key={track.id}
                    trackId={track.id}

                    animateLayout={index < 12}
                    index={index}
                    className={`song-row ${currentId === track.id ? 'current' : ''}${offlineTrack ? ' is-offline-track' : ''}`}
                    aria-disabled={offlineTrack || undefined}
                    onClick={(event) => {
                      if (offlineTrack) return;
                      if (!(event.target as HTMLElement).closest('button,a,input,.artist-credits'))
                        onPlay(tracks, track.id);
                    }}
                  >
                    <button
                      className="row-play"
                      aria-label={
                        offlineTrack
                          ? t('{title} requires an internet connection', { title: track.title })
                          : `Play ${track.title}`
                      }
                      disabled={offlineTrack}
                      onClick={() => {
                        if (!offlineTrack) onPlay(tracks, track.id);
                      }}
                    >
                      {currentId === track.id && playing ? (
                        <PlayingIndicator />
                      ) : (
                        <>
                          <span>{index + 1}</span>
                          <Play className="hover-play" size={19} />
                        </>
                      )}
                    </button>
                    <div className="song-title-button">
                      <button
                        className="song-cover-play"
                        aria-label={t('Play artwork for {title}', { title: track.title })}
                        disabled={offlineTrack}
                        onClick={() => {
                          if (!offlineTrack) onPlay(tracks, track.id);
                        }}
                      >
                        <Artwork track={track} />
                      </button>
                      <div className="track-info">
                        <button
                          className="song-name"
                          disabled={offlineTrack}
                          onClick={() => {
                            if (!offlineTrack) onPlay(tracks, track.id);
                          }}
                          aria-label={`${
                            offlineTrack
                              ? t('{title} by {artist} (offline)', {
                                  title: track.title,
                                  artist: track.artist,
                                })
                              : t('Play {title} by {artist}', {
                                  title: track.title,
                                  artist: track.artist,
                                })
                          }${isYouTubeTrack(track) ? ' · YouTube' : ''}`}
                          title={offlineTrack ? t('Needs an internet connection') : track.title}
                        >
                          <strong>{track.title}</strong>
                          {isYouTubeTrack(track) && (
                            <span className="youtube-track-mark" aria-hidden="true" title="YouTube">
                              <YouTube size={15} />
                            </span>
                          )}
                          {offlineTrack && (
                            <span className="offline-track-pill">{t('Offline')}</span>
                          )}
                        </button>
                        <ArtistCredits
                          artist={track.artist}
                          onArtist={onArtist}
                          className="song-artist-link"
                        />
                      </div>
                    </div>
                    <button
                      className="album-name metadata-link"
                      onClick={() => onAlbum?.(track)}
                      aria-label={t('Open album {album}', { album: track.album })}
                      title={track.album}
                    >
                      <Albums size={15} />
                      <span>{albumDisplay(track.album).name}</span>
                    </button>
                    <span className="song-duration">
                      {track.duration ? formatTime(track.duration) : '-'}
                    </span>
                    <div className="song-actions">
                      <PlayerActionButton
                        action="favorite"
                        value={track.favorite}
                        className={`icon-button row-favorite ${track.favorite ? 'active' : ''}`}
                        aria-label={t(track.favorite ? 'Unfavorite {title}' : 'Favorite {title}', {
                          title: track.title,
                        })}
                        aria-pressed={track.favorite}
                        onClick={() => onFavorite(track)}
                      >
                        <Heart size={20} fill={track.favorite ? 'currentColor' : 'none'} />
                      </PlayerActionButton>
                      <button
                        className="icon-button mobile-more"
                        aria-label={t('Options for {title}', { title: track.title })}
                        onClick={() => onMore(track)}
                      >
                        <MoreVertical size={23} />
                      </button>
                    </div>
                  </AnimatedListItem>
                );
              })}
              {rows.limit < tracks.length && (
                <li ref={rows.sentinelRef} className="song-row-sentinel" aria-hidden="true" />
              )}
            </AnimatePresence>
          </ol>
        </>
      )}
    </>
  );
});
