import { useLayoutEffect, useState } from 'react';
import { motion, useIsPresent } from 'motion/react';
import { Artwork } from './Artwork';
import { MixCueLabel } from './MixCueVisual';
import { formatTime, type Track } from '../domain/types';
import type { MixCue } from '../ui/mixCue';

type Box = {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize?: number;
  radius?: number;
};

type PartKey = 'cover' | 'title' | 'artist' | 'album' | 'times' | 'cue' | 'progress' | 'lyrics';

type Parts = Record<PartKey, { normal: Box | null; idle: Box | null }>;

const MORPH_SECONDS = 0.48;
const MORPH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const FLIGHT_CLASS = 'idle-morph-flight';

const SELECTORS: Record<PartKey, { normal: string; idle: string }> = {
  cover: { normal: '.stage-cover', idle: '.idle-sleeve' },
  title: { normal: '.stage-track h3', idle: '.idle-credit h2' },
  artist: { normal: '.stage-artist', idle: '.idle-artist' },
  album: { normal: '.stage-album', idle: '.idle-album' },
  times: { normal: '.stage-times', idle: '.idle-time' },
  cue: { normal: '.stage-cue', idle: '.idle-mix-cue' },
  progress: { normal: '.wave-seek', idle: '.idle-progress' },
  lyrics: { normal: '.stage-lyrics', idle: '.lyrics-cinematic' },
};

function validBox(box: Pick<Box, 'left' | 'top' | 'width' | 'height'> | null): box is Box {
  return (
    !!box &&
    [box.left, box.top, box.width, box.height].every(Number.isFinite) &&
    box.width > 0 &&
    box.height > 0
  );
}

function measureElement(element: Element | null, withRadius: boolean): Box | null {
  if (!(element instanceof HTMLElement)) return null;
  const rect = element.getBoundingClientRect();
  if (!Number.isFinite(rect.left) || !Number.isFinite(rect.top)) return null;
  const style = getComputedStyle(element);
  const box: Box = {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
  const fontSize = Number.parseFloat(style.fontSize);
  if (Number.isFinite(fontSize) && fontSize > 0) box.fontSize = fontSize;
  if (withRadius) {
    const raw = Number.parseFloat(style.borderTopLeftRadius);
    if (Number.isFinite(raw)) {
      box.radius = style.borderTopLeftRadius.endsWith('%')
        ? (raw * Math.min(rect.width, rect.height)) / 100
        : raw;
    }
  }
  return box;
}

/**
 * Shared-element morph between the ordinary Now Playing layout and the
 * immersive idle scene. The idle stage and the normal view swap underneath,
 * while these ghosts travel from one geometry to the other — cover, credits,
 * Mix cue, timeline and the lyrics surface — so the transition reads as one
 * object settling rather than a hard cut. Destinations stay hidden until the
 * ghosts land. Rendered inside the player modal; inert when animation is
 * disabled by the caller.
 */
export function PlayerIdleMorph({
  track,
  cue,
  time,
  duration,
}: {
  track: Track;
  cue: MixCue | null;
  time: number;
  duration: number;
}) {
  const present = useIsPresent();
  const [parts, setParts] = useState<Parts | null>(null);
  const [settled, setSettled] = useState(false);

  // Hide the destination geometry while ghosts are in flight; measure both
  // sides after the idle stage has painted. Re-runs when the parent flips
  // presence (wake), so the exit flight gets fresh geometry too.
  useLayoutEffect(() => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog.player-modal[open]');
    if (!dialog) return undefined;
    dialog.classList.add(FLIGHT_CLASS);
    const frame = requestAnimationFrame(() => {
      setSettled(false);
      const next = {} as Parts;
      for (const key of Object.keys(SELECTORS) as PartKey[]) {
        next[key] = {
          normal: measureElement(dialog.querySelector(SELECTORS[key].normal), key === 'cover'),
          idle: measureElement(dialog.querySelector(SELECTORS[key].idle), key === 'cover'),
        };
      }
      setParts(next);
    });
    const timeout = window.setTimeout(
      () => {
        dialog.classList.remove(FLIGHT_CLASS);
        setSettled(true);
      },
      MORPH_SECONDS * 1000 + 120,
    );
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      dialog.classList.remove(FLIGHT_CLASS);
    };
  }, [present]);

  const swap = (a: Box | null, b: Box | null): [Box | null, Box | null] =>
    present ? [a, b] : [b, a];

  const renderGhost = (key: PartKey): React.ReactNode => {
    const normal = parts?.[key].normal ?? null;
    const idle = parts?.[key].idle ?? null;
    const [from, to] = swap(normal, idle);
    if (!validBox(from) || !validBox(to)) return null;
    const common = {
      className: `player-idle-morph-piece player-idle-morph-piece--${key}`,
      'aria-hidden': true as const,
      initial: {
        left: from.left,
        top: from.top,
        width: from.width,
        height: from.height,
        borderRadius: from.radius ?? 0,
        opacity: 1,
      },
      animate: {
        left: to.left,
        top: to.top,
        width: to.width,
        height: to.height,
        borderRadius: to.radius ?? from.radius ?? 0,
        opacity: 1,
      },
      transition: {
        duration: MORPH_SECONDS,
        ease: MORPH_EASE,
        opacity: { duration: 0.22, ease: 'easeInOut' as const },
      },
    };
    switch (key) {
      case 'cover':
        return (
          <motion.div key={key} {...common}>
            <Artwork track={track} className="player-idle-morph-artwork" />
          </motion.div>
        );
      case 'title':
        return (
          <motion.div
            key={key}
            {...common}
            className={`${common.className} player-idle-morph-text`}
          >
            <motion.span
              className="player-idle-morph-text-inner"
              initial={{ fontSize: from.fontSize ?? 18, y: 0 }}
              animate={{ fontSize: to.fontSize ?? 18 }}
              transition={common.transition}
            >
              {track.title}
            </motion.span>
          </motion.div>
        );
      case 'artist':
        return (
          <motion.div
            key={key}
            {...common}
            className={`${common.className} player-idle-morph-text`}
          >
            <motion.span
              className="player-idle-morph-text-inner"
              initial={{ fontSize: from.fontSize ?? 15 }}
              animate={{ fontSize: to.fontSize ?? 15 }}
              transition={common.transition}
            >
              {track.artist}
            </motion.span>
          </motion.div>
        );
      case 'album':
        return (
          <motion.div
            key={key}
            {...common}
            className={`${common.className} player-idle-morph-text player-idle-morph-album`}
          >
            <motion.span
              className="player-idle-morph-text-inner"
              initial={{ fontSize: from.fontSize ?? 12 }}
              animate={{ fontSize: to.fontSize ?? 12 }}
              transition={common.transition}
            >
              {track.album}
            </motion.span>
          </motion.div>
        );
      case 'times':
        return (
          <motion.div
            key={key}
            {...common}
            className={`${common.className} player-idle-morph-text player-idle-morph-times`}
          >
            <motion.span
              className="player-idle-morph-text-inner"
              initial={{ fontSize: from.fontSize ?? 12 }}
              animate={{ fontSize: to.fontSize ?? 12 }}
              transition={common.transition}
            >
              {`${formatTime(time)} / ${formatTime(duration)}`}
            </motion.span>
          </motion.div>
        );
      case 'cue':
        if (!cue) return null;
        return (
          <motion.div
            key={key}
            {...common}
            className={`${common.className} player-idle-morph-text player-idle-morph-cue`}
          >
            <MixCueLabel cue={cue} />
          </motion.div>
        );
      case 'progress':
        return (
          <motion.div
            key={key}
            {...common}
            className={`${common.className} player-idle-morph-progress`}
          >
            <span className="player-idle-morph-progress-track" />
            <motion.span
              className="player-idle-morph-progress-fill"
              style={{ scaleX: duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0 }}
            />
          </motion.div>
        );
      case 'lyrics':
        return (
          <motion.div
            key={key}
            {...common}
            className={`${common.className} player-idle-morph-lyrics`}
          />
        );
      default:
        return null;
    }
  };

  if (!parts || settled) return null;
  return (
    <div className="player-idle-morph" aria-hidden="true">
      {(Object.keys(SELECTORS) as PartKey[]).map(renderGhost)}
    </div>
  );
}
