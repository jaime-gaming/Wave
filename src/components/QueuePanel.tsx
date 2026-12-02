import { ArtistCredits } from './ArtistCredits';
import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { ListMusic, Plus, AudioLines, Pause, GripVertical } from './Glyphs';
import { Artwork } from './Artwork';
import { EmptyState } from './EmptyState';
import { formatTime, type Track } from '../domain/types';
import { isYouTubeTrack } from '../domain/youtubeTrack';
import { useOnline } from '../ui/network';
import type { usePlayer } from '../hooks/usePlayer';
import { useWaveMotion } from '../ui/motion';
import { moveId } from '../domain/order';
import { useT } from '../i18n';
function QueueRow({
  track,
  index,
  player,
  onMove,
  onDragPosition,
  onDragEnd,
  onArtist,
}: {
  track: Track;
  index: number;
  player: ReturnType<typeof usePlayer>;
  onMove: (direction: -1 | 1) => void;
  onDragPosition: (clientY: number) => void;
  onDragEnd: () => void;
  onArtist?: (name: string) => void;
}) {
  const controls = useDragControls(),
    animation = useWaveMotion(),
    t = useT(),
    online = useOnline(),
    offlineTrack = !online && isYouTubeTrack(track),
    current = track.id === player.current?.id;
  return (
    <Reorder.Item
      value={track.id}
      dragListener={false}
      dragControls={controls}
      onDrag={(event) => {
        if ('clientY' in event) onDragPosition(event.clientY);
      }}
      onDragEnd={onDragEnd}
      layout={animation.enabled ? 'position' : undefined}
      transition={animation.fast}
      className={`queue-entry ${current ? 'current' : ''}${offlineTrack ? ' is-offline-track' : ''}`}
      aria-current={current ? 'true' : undefined}
      aria-disabled={offlineTrack || undefined}
      data-past={index < player.state.index}
      data-track-id={track.id}
    >
      <button
        className="queue-entry__play"
        aria-disabled={offlineTrack || undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        aria-description={t('Use Alt and the arrow keys to change the order.')}
        onKeyDown={(event) => {
          if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault();
            onMove(event.key === 'ArrowUp' ? -1 : 1);
          }
        }}
        onClick={() => {
          if (!offlineTrack) player.dispatch({ type: 'jump', id: track.id });
        }}
        aria-label={
          offlineTrack
            ? t('{title} requires an internet connection', { title: track.title })
            : t('Play {title} from queue', { title: track.title })
        }
      >
        <span className="queue-entry__number" aria-hidden="true">
          {current ? (
            player.state.playing ? (
              <AudioLines size={18} />
            ) : (
              <Pause size={18} />
            )
          ) : (
            index + 1
          )}
        </span>
        <Artwork track={track} />
        <span className="queue-entry__info">
          <strong>
            {track.title}
            {offlineTrack && <span className="offline-track-pill">{t('Offline')}</span>}
          </strong>
          <span aria-hidden="true">&nbsp;</span>
        </span>
        <span className="queue-entry__time">{formatTime(track.duration)}</span>
      </button>
      <ArtistCredits artist={track.artist} onArtist={onArtist} className="queue-entry__artists" />
      <button
        type="button"
        className="icon-button queue-entry__drag"
        aria-label={t('Move {title} in queue', { title: track.title })}
        aria-description={t('Drag to move, or use Alt and the arrow keys.')}
        onPointerDown={(event) => {
          controls.start(event);
        }}
        onKeyDown={(event) => {
          if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault();
            onMove(event.key === 'ArrowUp' ? -1 : 1);
          }
        }}
      >
        <GripVertical size={19} aria-hidden="true" />
      </button>
      <button
        className="icon-button queue-entry__remove"
        onClick={() => player.dispatch({ type: 'remove', id: track.id })}
        aria-label={t('Remove {title} from queue', { title: track.title })}
      >
        <span aria-hidden="true">×</span>
      </button>
    </Reorder.Item>
  );
}
export function QueuePanel({
  player,
  tracks,
  onAdd,
  onArtist,
}: {
  onArtist?: (name: string) => void;
  player: ReturnType<typeof usePlayer>;
  tracks: Track[];
  onAdd: () => void;
}) {
  const t = useT();
  const list = useRef<HTMLOListElement>(null),
    animation = useWaveMotion();
  const [announcement, setAnnouncement] = useState('');
  const scrollSpeed = useRef(0),
    scrollFrame = useRef<number | null>(null);
  const stopScrolling = useCallback(() => {
    scrollSpeed.current = 0;
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  }, []);
  const onDragPosition = (y: number) => {
    const bounds = list.current?.getBoundingClientRect();
    if (!bounds) return;
    const edge = Math.min(48, bounds.height / 4);
    scrollSpeed.current =
      y < bounds.top + edge
        ? -Math.min(12, Math.max(0, (bounds.top + edge - y) / 3))
        : y > bounds.bottom - edge
          ? Math.min(12, Math.max(0, (y - bounds.bottom + edge) / 3))
          : 0;
    if (scrollFrame.current !== null || !scrollSpeed.current) return;
    const scroll = () => {
      if (!list.current || !scrollSpeed.current) {
        scrollFrame.current = null;
        return;
      }
      list.current.scrollTop += scrollSpeed.current;
      scrollFrame.current = requestAnimationFrame(scroll);
    };
    scrollFrame.current = requestAnimationFrame(scroll);
  };
  useEffect(() => stopScrolling, [stopScrolling]);
  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const queue = useMemo(
    () => player.state.queue.flatMap((id) => byId.get(id) ?? []),
    [player.state.queue, byId],
  );
  const total = queue.reduce((sum, t) => sum + (Number.isFinite(t.duration) ? t.duration : 0), 0);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest', behavior: animation.enabled ? 'smooth' : 'instant' });
  }, [player.current?.id, animation.enabled]);
  return (
    <aside className="listening-queue" aria-label={t('Playback queue')}>
      <div className="listening-queue__summary">
        <span>
          {queue.length} {t(queue.length === 1 ? 'song' : 'songs')}
          {total > 0 ? ` · ${formatTime(total)}` : ''}
        </span>
        <button className="tonal-button" onClick={onAdd}>
          <Plus size={18} />
          {t('Add songs to queue')}
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
      {!queue.length ? (
        <EmptyState
          className="listening-queue__empty"
          symbolClassName="listening-queue__empty-symbol"
          level={3}
          icon={<ListMusic size={40} />}
          title={t('Queue is empty')}
          description={t('Choose the songs you want to hear next.')}
        />
      ) : (
        <Reorder.Group
          as="ol"
          ref={list}
          axis="y"
          layoutScroll
          values={player.state.queue}
          onReorder={player.reorderQueue}
          className="queue-list listening-queue__list"
        >
          {queue.map((track, index) => (
            <QueueRow
              key={track.id}
              track={track}
              onArtist={onArtist}
              index={index}
              player={player}
              onDragPosition={onDragPosition}
              onDragEnd={stopScrolling}
              onMove={(direction) => {
                const ids = moveId(player.state.queue, track.id, direction);
                player.reorderQueue(ids);
                setAnnouncement(
                  t('{title}, position {index} of {count}', {
                    title: track.title,
                    index: ids.indexOf(track.id) + 1,
                    count: ids.length,
                  }),
                );
              }}
            />
          ))}
        </Reorder.Group>
      )}
    </aside>
  );
}
