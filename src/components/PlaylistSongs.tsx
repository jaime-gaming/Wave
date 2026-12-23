import { useCallback, useEffect, useRef, useState } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { Artwork } from './Artwork';
import { PlayingIndicator } from './PlayingIndicator';
import { ArtistCredits } from './ArtistCredits';
import { Albums, Heart, MoreVertical, Play, YouTube } from './Glyphs';
import { albumDisplay } from '../domain/albumNames';
import { PlayerActionButton } from './PlayerActionButton';
import { formatTime, type Track } from '../domain/types';
import { isYouTubeTrack } from '../domain/youtubeTrack';
import { moveId } from '../domain/order';
import { useOnline } from '../ui/network';
import { useWaveMotion } from '../ui/motion';
import { useT } from '../i18n';

function PlaylistSong({
  track,
  index,
  count,
  currentId,
  playing,
  busy,
  onPlay,
  onFavorite,
  onMore,
  onArtist,
  onAlbum,
  onMove,
  onDragEnd,
  onDragPosition,
  songRow,
}: {
  track: Track;
  index: number;
  count: number;
  currentId?: string;
  playing: boolean;
  busy: boolean;
  songRow?: boolean;
  onPlay: () => void;
  onFavorite: () => void;
  onMore: () => void;
  onArtist?: (name: string) => void;
  onAlbum?: (track: Track) => void;
  onMove: (direction: -1 | 1) => void;
  onDragEnd: () => void;
  onDragPosition: (y: number) => void;
}) {
  const t = useT();
  const controls = useDragControls();
  const animation = useWaveMotion();
  const online = useOnline();
  const offline = !online && isYouTubeTrack(track);
  const dragging = useRef(false);
  const startDrag = (event: React.PointerEvent) => {
    if (!busy && event.button === 0) controls.start(event);
  };
  const play = (event?: React.MouseEvent) => {
    if (dragging.current || offline) return;
    if (event && (event.target as HTMLElement).closest('.artist-credits')) return;
    onPlay();
  };
  const aria = offline
    ? t('{title} requires an internet connection', { title: track.title })
    : t('Play {title} by {artist}', { title: track.title, artist: track.artist });
  if (songRow) {
    // The album reorder list keeps the library's old song-row look; only the
    // rows themselves are draggable. Markup mirrors LibraryContent's rows.
    return (
      <Reorder.Item
        value={track.id}
        dragListener={false}
        dragControls={controls}
        layout={animation.enabled ? 'position' : undefined}
        transition={animation.reorder}
        onDrag={(event) => {
          if ('clientY' in event) onDragPosition(event.clientY);
        }}
        onDragStart={() => {
          dragging.current = true;
        }}
        onDragEnd={() => {
          onDragEnd();
          window.setTimeout(() => {
            dragging.current = false;
          }, 0);
        }}
        className={`song-row${currentId === track.id ? ' current' : ''}${offline ? ' is-offline-track' : ''}`}
        data-track-id={track.id}
      >
        <button
          className="row-play"
          aria-label={aria}
          aria-disabled={offline || undefined}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          aria-description={t('Drag to move, or use Alt and the arrow keys.')}
          onPointerDown={startDrag}
          onKeyDown={(event) => {
            if (!busy && event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
              event.preventDefault();
              onMove(event.key === 'ArrowUp' ? -1 : 1);
            }
          }}
          onClick={() => play()}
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
            aria-disabled={offline || undefined}
            onPointerDown={startDrag}
            onClick={() => play()}
          >
            <Artwork track={track} />
          </button>
          <div className="track-info">
            <button
              className="song-name"
              aria-disabled={offline || undefined}
              aria-label={`${aria}${isYouTubeTrack(track) ? ' · YouTube' : ''}`}
              title={offline ? t('Needs an internet connection') : track.title}
              onPointerDown={startDrag}
              onClick={() => play()}
            >
              <strong>{track.title}</strong>
              {isYouTubeTrack(track) && (
                <span className="youtube-track-mark" aria-hidden="true" title="YouTube">
                  <YouTube size={15} />
                </span>
              )}
              {offline && <span className="offline-track-pill">{t('Offline')}</span>}
            </button>
            <ArtistCredits artist={track.artist} onArtist={onArtist} className="song-artist-link" />
          </div>
        </div>
        {onAlbum && (
          <button
            className="album-name metadata-link"
            onClick={() => onAlbum(track)}
            aria-label={t('Open album {album}', { album: track.album })}
            title={track.album}
          >
            <Albums size={15} />
            <span>{albumDisplay(track.album).name}</span>
          </button>
        )}
        <span className="song-duration">{track.duration ? formatTime(track.duration) : '-'}</span>
        <div className="song-actions">
          <PlayerActionButton
            action="favorite"
            value={track.favorite}
            className={`icon-button row-favorite ${track.favorite ? 'active' : ''}`}
            aria-label={t(track.favorite ? 'Unfavorite {title}' : 'Favorite {title}', {
              title: track.title,
            })}
            aria-pressed={track.favorite}
            onClick={onFavorite}
          >
            <Heart size={20} fill={track.favorite ? 'currentColor' : 'none'} />
          </PlayerActionButton>
          <button
            className="icon-button mobile-more"
            aria-label={t('Options for {title}', { title: track.title })}
            onClick={onMore}
          >
            <MoreVertical size={23} />
          </button>
        </div>
        <span className="sr-only">
          {t('{title}, position {index} of {count}', {
            title: track.title,
            index: index + 1,
            count,
          })}
        </span>
      </Reorder.Item>
    );
  }
  return (
    <Reorder.Item
      value={track.id}
      dragListener={false}
      dragControls={controls}
      layout={animation.enabled ? 'position' : undefined}
      transition={animation.reorder}
      onDrag={(event) => {
        if ('clientY' in event) onDragPosition(event.clientY);
      }}
      onDragStart={() => {
        dragging.current = true;
      }}
      onDragEnd={() => {
        onDragEnd();
        window.setTimeout(() => {
          dragging.current = false;
        }, 0);
      }}
      className={`playlist-song${currentId === track.id ? ' current' : ''}${offline ? ' is-offline-track' : ''}`}
      data-track-id={track.id}
    >
      <button
        className="playlist-song-main"
        aria-label={aria}
        aria-disabled={offline || undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        aria-description={t('Drag to move, or use Alt and the arrow keys.')}
        onPointerDown={startDrag}
        onKeyDown={(event) => {
          if (!busy && event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault();
            onMove(event.key === 'ArrowUp' ? -1 : 1);
          }
        }}
        onClick={() => play()}
      >
        <span className="playlist-song-number" aria-hidden="true">
          {currentId === track.id && playing ? <PlayingIndicator /> : index + 1}
        </span>
        <Artwork track={track} />
        <span className="playlist-song-info">
          <strong>
            {track.title}
            {isYouTubeTrack(track) && <YouTube size={15} />}
            {offline && <span className="offline-track-pill">{t('Offline')}</span>}
          </strong>
          <span aria-hidden="true">&nbsp;</span>
        </span>
        <span className="playlist-song-time">
          {track.duration ? formatTime(track.duration) : '–'}
        </span>
      </button>
      <ArtistCredits artist={track.artist} onArtist={onArtist} className="playlist-song-artists" />
      {onAlbum && (
        <button
          className="playlist-song-album metadata-link"
          onClick={() => onAlbum(track)}
          aria-label={t('Open album {album}', { album: track.album })}
          title={track.album}
        >
          <Albums size={15} />
          <span>{albumDisplay(track.album).name}</span>
        </button>
      )}
      <PlayerActionButton
        action="favorite"
        value={track.favorite}
        className={`icon-button playlist-song-favorite${track.favorite ? ' active' : ''}`}
        aria-pressed={track.favorite}
        aria-label={t(track.favorite ? 'Unfavorite {title}' : 'Favorite {title}', {
          title: track.title,
        })}
        onClick={onFavorite}
      >
        <Heart size={20} fill={track.favorite ? 'currentColor' : 'none'} />
      </PlayerActionButton>
      <button
        className="icon-button playlist-song-more"
        aria-label={t('Options for {title}', { title: track.title })}
        onClick={onMore}
      >
        <MoreVertical size={22} />
      </button>
      <span className="sr-only">
        {t('{title}, position {index} of {count}', { title: track.title, index: index + 1, count })}
      </span>
    </Reorder.Item>
  );
}

/** Queue-like direct manipulation; changes are saved once the drag ends. */
export function PlaylistSongs({
  tracks,
  currentId,
  playing,
  songRow,
  onPlay,
  onFavorite,
  onMore,
  onArtist,
  onAlbum,
  onSave,
}: {
  tracks: Track[];
  currentId?: string;
  playing: boolean;
  /** Rows reuse the library's old song-row style (drag-to-reorder kept); used by the album view. */
  songRow?: boolean;
  onPlay: (tracks: Track[], id: string) => void;
  onFavorite: (track: Track) => void;
  onMore: (track: Track) => void;
  onArtist?: (name: string) => void;
  onAlbum?: (track: Track) => void;
  onSave: (ids: string[]) => Promise<boolean>;
}) {
  const t = useT();
  const [ids, setIds] = useState(() => tracks.map((track) => track.id));
  const idsRef = useRef(ids);
  const savedRef = useRef(ids);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const speed = useRef(0);
  const frame = useRef<number | null>(null);
  const stopScrolling = useCallback(() => {
    speed.current = 0;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  useEffect(() => stopScrolling, [stopScrolling]);
  const scrollNearEdge = (y: number) => {
    const edge = Math.min(72, window.innerHeight / 5);
    speed.current =
      y < edge
        ? -Math.min(14, (edge - y) / 3)
        : y > window.innerHeight - edge
          ? Math.min(14, (y - window.innerHeight + edge) / 3)
          : 0;
    if (frame.current !== null || !speed.current) return;
    const tick = () => {
      if (!speed.current) {
        frame.current = null;
        return;
      }
      window.scrollBy(0, speed.current);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };
  const signature = tracks.map((track) => track.id).join('\0');
  useEffect(() => {
    const next = signature ? signature.split('\0') : [];
    idsRef.current = next;
    savedRef.current = next;
    // Keep the local drag order in sync with changes made elsewhere, such as removing a song.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIds(next);
  }, [signature]);
  const setOrder = (next: string[]) => {
    idsRef.current = next;
    setIds(next);
  };
  const save = async (next: string[]) => {
    if (next.every((id, index) => id === savedRef.current[index])) return;
    setBusy(true);
    setError('');
    try {
      if (await onSave(next)) savedRef.current = next;
      else {
        setOrder(savedRef.current);
        setError(
          t('Order could not be saved. The collection may have changed; reopen it and try again.'),
        );
      }
    } catch {
      setOrder(savedRef.current);
      setError(
        t('Order could not be saved. The collection may have changed; reopen it and try again.'),
      );
    } finally {
      setBusy(false);
    }
  };
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const ordered = ids.flatMap((id) => byId.get(id) ?? []);
  return (
    <div className="playlist-songs">
      <p className="playlist-order-hint">{t('Drag to move, or use Alt and the arrow keys.')}</p>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Reorder.Group
        as="ol"
        axis="y"
        values={ids}
        onReorder={setOrder}
        className="playlist-song-list"
      >
        {ordered.map((track, index) => (
          <PlaylistSong
            key={track.id}
            track={track}
            index={index}
            count={ordered.length}
            currentId={currentId}
            playing={playing}
            busy={busy}
            songRow={songRow}
            onPlay={() => onPlay(ordered, track.id)}
            onFavorite={() => onFavorite(track)}
            onMore={() => onMore(track)}
            onArtist={onArtist}
            onAlbum={onAlbum}
            onDragPosition={scrollNearEdge}
            onDragEnd={() => {
              stopScrolling();
              void save(idsRef.current);
            }}
            onMove={(direction) => {
              const next = moveId(idsRef.current, track.id, direction);
              setOrder(next);
              void save(next);
              setAnnouncement(
                t('{title}, position {index} of {count}', {
                  title: track.title,
                  index: next.indexOf(track.id) + 1,
                  count: next.length,
                }),
              );
            }}
          />
        ))}
      </Reorder.Group>
    </div>
  );
}
