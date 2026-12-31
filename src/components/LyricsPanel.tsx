import { canLookup } from '../domain/lyricsLookup';
import { memo, useMemo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Captions,
  SlidersHorizontal,
  RotateCcw,
  FileText,
  LocateFixed,
  Pencil,
  Download,
  RefreshCw,
  WifiOff,
  Minus,
  Plus,
  Music2,
} from './Glyphs';
import {
  activeLyricIndex,
  lyricFillProgress,
  lyricFillTokens,
  timedWordProgress,
  type Lyrics,
  type LyricLine,
} from '../domain/lyrics';
import { karaokeWords, wordProgress } from '../domain/wordTiming';
import type { Track } from '../domain/types';
import { useWaveMotion } from '../ui/motion';
import { networkAriaLabel, networkLabel, useOnline } from '../ui/network';
import { useT } from '../i18n';
const LyricRow = memo(function LyricRow({
  readOnly = false,
  line,
  active,
  passed,
  progress,
  onSeek,
  seconds = 0,
  offsetMs = 0,
  nextLine,
  duration,
  karaoke = true,
}: {
  seconds?: number;
  offsetMs?: number;
  nextLine?: number;
  duration?: number;
  karaoke?: boolean;
  readOnly?: boolean;
  line: LyricLine;
  active: boolean;
  passed: boolean;
  progress: number;
  onSeek: (time: number) => void;
}) {
  const animation = useWaveMotion();
  const t = useT();
  const tokens = useMemo(() => lyricFillTokens(line.text || '♪'), [line.text]);
  const wordTokens = line.words?.map((word) => ({
    ...word,
    fill: timedWordProgress(word, seconds, offsetMs, nextLine, duration),
  }));

  const karaokeTokens = useMemo(() => {
    if (!karaoke || line.time === undefined) return null;
    const words = karaokeWords(line, nextLine, duration);
    if (!words.length) return null;
    const clock = seconds - offsetMs / 1000;
    return words.map((word) => ({
      text: word.text,
      start: word.start,
      end: word.end,
      source: word.source,
      fill: wordProgress(word, clock),
    }));
  }, [karaoke, line, nextLine, duration, seconds, offsetMs]);
  const Row = readOnly ? motion.p : motion.button;
  return (
    <Row
      className={`lyric-line ${active ? 'active' : ''}`}
      title={readOnly ? undefined : line.text}
      data-active={active}
      aria-current={active ? 'true' : undefined}
      aria-label={
        readOnly
          ? line.text || t('Instrumental')
          : t('Seek to lyric: {line}', { line: line.text || t('Instrumental') })
      }
      onClick={readOnly ? undefined : () => onSeek(line.time!)}
      animate={
        animation.enabled
          ? {
              opacity: active ? 1 : passed ? 0.6 : 0.76,
              x: active ? 8 : 0,
              scale: active ? 1 : 0.97,
            }
          : { opacity: 1, x: 0, scale: 1 }
      }
      transition={animation.fast}
    >
      <span
        className="lyric-text"
        aria-hidden="true"
        data-fill={active ? progress : passed ? 1 : 0}
      >
        {(karaokeTokens ?? wordTokens ?? tokens).map((token, i) => {
          const fill = passed
            ? 1
            : 'fill' in token
              ? token.fill
              : Math.max(
                  0,
                  Math.min(
                    1,
                    (progress - (token as (typeof tokens)[number]).start) /
                      ((token as (typeof tokens)[number]).end -
                        (token as (typeof tokens)[number]).start),
                  ),
                );
          return /^\s+$/u.test(token.text) ? (
            token.text
          ) : (
            <span
              key={i}
              className="lyric-word"
              data-word-fill={fill}
              data-word-source={
                'source' in token ? (token as { source: string }).source : undefined
              }
              style={{
                backgroundImage: `linear-gradient(90deg, var(--player-ink) ${fill * 100}%, var(--player-muted) ${fill * 100}%)`,
              }}
            >
              {token.text}
            </span>
          );
        })}
      </span>
    </Row>
  );
});
export function LyricsPanel({
  track,
  time: reportedTime,
  readTime,
  playing = false,
  duration,
  onSeek,
  onEdit,
  loading = false,
  automatic = true,
  onRetry,
  onOffset,
  stage = false,
  cinematic = false,
  karaoke = true,
}: {
  readTime?: () => number;
  playing?: boolean;
  stage?: boolean;
  cinematic?: boolean;

  karaoke?: boolean;
  track: Track;
  time: number;
  duration?: number;
  onSeek: (time: number) => void;
  onEdit: () => void;
  loading?: boolean;
  automatic?: boolean;
  onRetry?: () => void;
  onOffset?: (lyrics: Lyrics) => Promise<boolean>;
}) {
  const t = useT();
  const [nativeTime, setNativeTime] = useState(reportedTime);
  useEffect(() => {
    if (!playing || !readTime) return;
    let frame = 0,
      last = 0;
    const sample = (now: number) => {
      frame = 0;
      if (document.hidden) return;
      if (now - last >= 80) {
        setNativeTime(readTime());
        last = now;
      }
      frame = requestAnimationFrame(sample);
    };
    const visibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!frame) {
        // Catch up immediately after a background tab becomes visible.
        setNativeTime(readTime());
        frame = requestAnimationFrame(sample);
      }
    };
    document.addEventListener('visibilitychange', visibility);
    visibility();
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      cancelAnimationFrame(frame);
    };
  }, [readTime, playing]);
  const time = playing && readTime ? nativeTime : reportedTime;
  const pane = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true),
    [adjusting, setAdjusting] = useState(false);
  const animation = useWaveMotion();
  const resumeTimer = useRef<number | undefined>(undefined);
  const cancelResume = useCallback(() => {
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = undefined;
  }, []);
  const scheduleResume = useCallback(() => {
    cancelResume();
    resumeTimer.current = window.setTimeout(() => setFollow(true), 2000);
  }, [cancelResume]);
  useEffect(() => cancelResume, [cancelResume]);
  const lyrics = track.lyrics,
    index = lyrics ? activeLyricIndex(lyrics, time) : -1,
    activeTime = index >= 0 ? lyrics?.lines[index].time : undefined;
  // Provider attribution for LRCLIB results, as promised in THIRD_PARTY_NOTICES.md:
  // the player links back to the entry the lyrics came from.
  const numericProviderId = Number(lyrics?.providerId);
  const lrclibProviderId =
    lyrics?.source === 'lrclib' && Number.isSafeInteger(numericProviderId) && numericProviderId > 0
      ? numericProviderId
      : undefined;
  const synchronized = lyrics?.lines[0]?.time !== undefined;
  const lineProgress = lyrics ? lyricFillProgress(lyrics, time, duration) : 0;
  const seek = useCallback(
    (seconds: number) => {
      onSeek(Math.max(0, seconds + (lyrics?.offsetMs ?? 0) / 1000));
      cancelResume();
      setFollow(true);
    },
    [onSeek, lyrics?.offsetMs, cancelResume],
  );
  useLayoutEffect(() => {
    const el = pane.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const fit = (animate: boolean) => {
      const line = el.querySelector<HTMLElement>('.lyric-line.active');
      if (!line || (!follow && !cinematic)) return;
      cancelAnimationFrame(frame);
      const target = Math.max(
        0,
        Math.min(
          el.scrollHeight - el.clientHeight,
          line.offsetTop - el.clientHeight / 2 + line.clientHeight / 2,
        ),
      );
      if (!animate || !animation.enabled || Math.abs(target - el.scrollTop) < 1) {
        el.scrollTo({ top: target, behavior: 'instant' });
        return;
      }
      const start = el.scrollTop;
      let started: number | undefined;
      const move = (now: number) => {
        started ??= now;
        const progress = Math.min(1, (now - started) / 650);
        // A small overshoot settles back on the active line.
        const x = progress - 1;
        const ease = 1 + 2.25 * x * x * x + 1.25 * x * x;
        el.scrollTo({ top: start + (target - start) * ease, behavior: 'instant' });
        if (progress < 1) frame = requestAnimationFrame(move);
      };
      frame = requestAnimationFrame(move);
    };
    let initial = true;
    const observer = new ResizeObserver(() => {
      if (initial) {
        initial = false;
        return;
      }
      fit(false);
    });
    observer.observe(el);
    fit(true);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [cinematic, activeTime, lyrics?.raw, lyrics?.offsetMs, follow, animation.enabled]);
  const [timingError, setTimingError] = useState('');
  const adjustOffset = async (delta: number) => {
    if (!lyrics || !onOffset || adjusting) return;
    setAdjusting(true);
    setTimingError('');
    try {
      const saved = await onOffset({
        ...lyrics,
        offsetMs: Math.max(-10000, Math.min(10000, lyrics.offsetMs + delta)),
      });
      if (saved) setFollow(true);
      else setTimingError(t('Could not save timing. Try again.'));
    } catch {
      setTimingError(t('Could not save timing. Try again.'));
    } finally {
      setAdjusting(false);
    }
  };
  const online = useOnline();
  const retryAt = track.lyricsLookup?.retryAt ?? 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const cooldown = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const status = track.lyricsLookup?.status;
  return (
    <motion.section
      id={cinematic ? undefined : stage ? 'now-playing-lyrics' : undefined}
      className={`lyrics-panel ${stage ? 'lyrics-stage' : ''} ${cinematic ? 'lyrics-cinematic' : ''}`}
      aria-label={t('Song lyrics')}
      initial={animation.enabled ? { opacity: 0, y: 20, scale: 0.97 } : { opacity: 1 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={animation.expressive}
    >
      {!cinematic && !stage && (
        <div className="lyrics-heading">
          <h3>
            <Captions size={22} />
            {t('Lyrics')}
          </h3>
          <button className="icon-button" aria-label={t('Edit lyrics')} onClick={onEdit}>
            <Pencil size={20} />
          </button>
        </div>
      )}
      {lyrics?.lines.length ? (
        <>
          {!cinematic && synchronized && (
            <p className="lyrics-caption">{t('Tap a line to seek')}</p>
          )}
          <div
            ref={pane}
            className="lyrics-scroll"
            onMouseEnter={cancelResume}
            onWheel={() => {
              cancelResume();
              setFollow(false);
            }}
            onTouchMove={() => {
              cancelResume();
              setFollow(false);
            }}
            onMouseLeave={scheduleResume}
            onTouchEnd={scheduleResume}
            onTouchCancel={scheduleResume}
          >
            {lyrics.lines.map((line, i) =>
              line.time !== undefined ? (
                <LyricRow
                  readOnly={cinematic}
                  key={i}
                  line={line}
                  active={activeTime !== undefined && line.time === activeTime}
                  passed={activeTime !== undefined && line.time < activeTime}
                  progress={line.time === activeTime ? lineProgress : 0}
                  onSeek={seek}
                  seconds={line.time === activeTime ? time : 0}
                  offsetMs={lyrics.offsetMs}
                  nextLine={lyrics.lines.slice(i + 1).find((next) => next.time! > line.time!)?.time}
                  duration={duration}
                  karaoke={karaoke}
                />
              ) : (
                <p key={i} className="lyric-line plain">
                  <span className="lyric-text">{line.text}</span>
                </p>
              ),
            )}
          </div>
          {!cinematic && (
            <div className="lyrics-tools">
              {stage && (
                <button className="icon-button" aria-label={t('Edit lyrics')} onClick={onEdit}>
                  <Pencil size={18} />
                </button>
              )}
              {synchronized && (
                <button
                  className="text-button"
                  aria-pressed={follow}
                  onClick={() => {
                    cancelResume();
                    setFollow((value) => !value);
                  }}
                >
                  <LocateFixed size={18} />
                  <span className="sr-only">
                    {follow ? t('Following playback') : t('Follow playback')}
                  </span>
                </button>
              )}
              {lrclibProviderId !== undefined && (
                <a
                  className="text-button lyrics-provider"
                  href={`https://lrclib.net/lyrics/${lrclibProviderId}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  LRCLIB
                </a>
              )}
              {synchronized && onOffset && (
                <details className="lyrics-timing">
                  <summary aria-label={t('Adjust lyric timing')} title={t('Adjust lyric timing')}>
                    <SlidersHorizontal size={18} />
                  </summary>
                  <div className="lyrics-offset" aria-label={t('Lyric timing adjustment')}>
                    <button
                      className="icon-button"
                      aria-label={t('Show lyrics a little earlier')}
                      disabled={adjusting || lyrics.offsetMs <= -10000}
                      onClick={() => void adjustOffset(-100)}
                    >
                      <Minus size={16} />
                    </button>
                    <span aria-live="polite" aria-atomic="true">
                      {lyrics.offsetMs < 0
                        ? t('Earlier')
                        : lyrics.offsetMs > 0
                          ? t('Later')
                          : t('On time')}
                    </span>
                    <button
                      className="icon-button"
                      aria-label={t('Show lyrics a little later')}
                      disabled={adjusting || lyrics.offsetMs >= 10000}
                      onClick={() => void adjustOffset(100)}
                    >
                      <Plus size={16} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={t('Reset lyric timing')}
                      title={t('Reset lyric timing')}
                      disabled={adjusting || lyrics.offsetMs === 0}
                      onClick={() => void adjustOffset(-lyrics.offsetMs)}
                    >
                      <RotateCcw size={16} />
                    </button>
                    {timingError && (
                      <p className="lyrics-timing-error" role="alert">
                        {timingError}
                      </p>
                    )}
                  </div>
                </details>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="lyrics-empty">
          <motion.div
            className="lyrics-empty-symbol"
            animate={
              animation.enabled && loading
                ? { rotate: [0, -8, 8, 0], scale: [1, 1.08, 1] }
                : { rotate: 0, scale: 1 }
            }
            transition={loading ? { duration: 1.8, repeat: Infinity } : animation.fast}
          >
            {loading ? (
              <Download size={40} />
            ) : status === 'instrumental' ? (
              <Music2 size={40} />
            ) : status === 'error' ? (
              <WifiOff size={40} />
            ) : (
              <FileText size={40} />
            )}
          </motion.div>
          <h3>
            {status === 'instrumental' && !loading
              ? t('Instrumental')
              : !online
                ? t('No connection')
                : cooldown
                  ? t('Taking a breath')
                  : loading
                    ? t('Looking for lyrics')
                    : t('No lyrics yet')}
          </h3>
          <p>
            {status === 'instrumental' && !loading
              ? t('Enjoy the music.')
              : !online
                ? t('Lyrics search needs a connection. Anything already saved still shows.')
                : cooldown
                  ? t('Try again in {seconds} seconds.', { seconds: cooldown })
                  : loading
                    ? t('Searching for this song.')
                    : status === 'error'
                      ? t('The lyrics service did not answer.')
                      : t('Nothing matched this song.')}
          </p>
          {status !== 'instrumental' && (
            <span>
              {automatic
                ? !canLookup(track)
                  ? t('Add a title and artist in the song details to search for lyrics.')
                  : t('You can add your own lyrics if nothing matches.')
                : ''}
            </span>
          )}
          {!cinematic && (
            <div className="lyrics-empty-actions">
              {onRetry && (
                <button
                  className="tonal-button"
                  disabled={loading || cooldown > 0 || !canLookup(track) || !online}
                  aria-label={networkAriaLabel(online, t('Search again'))}
                  onClick={onRetry}
                >
                  <RefreshCw size={17} />
                  {networkLabel(online, t('Search again'))}
                </button>
              )}
              <button className="text-button" onClick={onEdit}>
                {t('Add lyrics')}
              </button>
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
}
