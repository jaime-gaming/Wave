import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { motion, useIsPresent } from 'motion/react';
import { Artwork } from './Artwork';
import type { Track } from '../domain/types';

type Box = {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
  filter: string;
  shadow: string;
};
function validMorphBox(box: Pick<Box, 'left' | 'top' | 'width' | 'height'>): boolean {
  return (
    [box.left, box.top, box.width, box.height].every(Number.isFinite) &&
    box.width > 0 &&
    box.height > 0
  );
}

export function PlayerMorphArtwork({
  barRef,
  track,
}: {
  barRef: RefObject<HTMLElement | null>;
  track: Track;
}) {
  const present = useIsPresent();
  const [bounds, setBounds] = useState<{ mini: Box; full: Box } | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(false);
  useLayoutEffect(() => {
    if (!present && ghost.current) ghost.current.style.visibility = 'visible';
  }, [present]);
  useEffect(() => {
    const sourceBar = barRef.current;

    let dialog: HTMLDialogElement | null = null;
    let observer: ResizeObserver | undefined;
    const measure = () => {
      const miniElement = sourceBar?.querySelector<HTMLElement>('.compact-cover-open');
      const fullElement = dialog?.querySelector<HTMLElement>('.stage-cover');
      const mini = miniElement?.getBoundingClientRect();
      const full = fullElement?.getBoundingClientRect();
      if (
        !mini ||
        !full ||
        !miniElement ||
        !fullElement ||
        !validMorphBox(mini) ||
        !validMorphBox(full)
      )
        return false;
      const box = (rect: DOMRect, element: HTMLElement, fallbackRadius: number): Box => {
        const style = getComputedStyle(element);
        const radius = Number.parseFloat(style.borderTopLeftRadius);
        const artwork = element.querySelector('.artwork');
        const filter = artwork ? getComputedStyle(artwork).filter : 'none';
        return {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          radius: Number.isFinite(radius)
            ? style.borderTopLeftRadius.endsWith('%')
              ? (radius * Math.min(rect.width, rect.height)) / 100
              : radius
            : fallbackRadius,
          filter: filter && filter !== 'none' ? filter : 'brightness(1)',
          shadow: style.boxShadow,
        };
      };
      const next = { mini: box(mini, miniElement, 12), full: box(full, fullElement, 30) };
      setBounds((previous) => {
        if (
          previous &&
          (['mini', 'full'] as const).every((key) =>
            (['left', 'top', 'width', 'height', 'radius', 'filter', 'shadow'] as const).every(
              (field) => previous[key][field] === next[key][field],
            ),
          )
        )
          return previous;
        return next;
      });
      return true;
    };
    const frame = requestAnimationFrame(() => {
      dialog = document.querySelector<HTMLDialogElement>('dialog.player-modal[open]');
      if (!measure()) return;
      dialog?.classList.add('player-cover-morph-ready', 'player-cover-morphing');
      sourceBar?.classList.add('player-cover-morph-source');
      window.addEventListener('resize', measure);
      window.visualViewport?.addEventListener('resize', measure);
      window.visualViewport?.addEventListener('scroll', measure);
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure);
        const cover = dialog?.querySelector('.stage-cover');
        if (cover) observer.observe(cover);
        const compact = sourceBar?.querySelector('.compact-cover-open');
        if (compact) observer.observe(compact);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('scroll', measure);
      observer?.disconnect();
      sourceBar?.classList.remove('player-cover-morph-source');
      dialog?.classList.remove('player-cover-morph-ready', 'player-cover-morphing');
    };
  }, [barRef]);
  if (!bounds) return null;
  return (
    <motion.div
      className="player-morph-art"
      ref={ghost}
      style={{ visibility: settled && present ? 'hidden' : 'visible' }}
      aria-hidden="true"
      initial={{
        left: bounds.mini.left,
        top: bounds.mini.top,
        width: bounds.mini.width,
        height: bounds.mini.height,
        borderRadius: bounds.mini.radius,
        filter: bounds.mini.filter,
        opacity: 1,
      }}

      animate={
        present
          ? {
              left: bounds.full.left,
              top: bounds.full.top,
              width: bounds.full.width,
              height: bounds.full.height,
              borderRadius: bounds.full.radius,
              filter: bounds.full.filter,
              opacity: 1,
            }
          : {
              left: bounds.mini.left,
              top: bounds.mini.top,
              width: bounds.mini.width,
              height: bounds.mini.height,
              borderRadius: bounds.mini.radius,
              filter: bounds.mini.filter,
              opacity: 1,
            }
      }
      transition={{
        duration: 0.48,
        ease: [0.22, 1, 0.36, 1],
        opacity: { duration: present ? 0.14 : 0, ease: 'easeInOut' },
      }}
      onAnimationComplete={() => {
        if (present && !settled) {
          if (ghost.current) ghost.current.style.visibility = 'hidden';
          document.querySelector('dialog.player-modal')?.classList.remove('player-cover-morphing');
          setSettled(true);
        }
      }}
    >
      <Artwork track={track} />
      <motion.span
        className="player-morph-shadow"
        style={{ boxShadow: bounds.mini.shadow }}
        initial={{ opacity: 1 }}
        animate={{ opacity: present ? 0 : 1 }}
        transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.span
        className="player-morph-shadow"
        style={{ boxShadow: bounds.full.shadow }}
        initial={{ opacity: 0 }}
        animate={{ opacity: present ? 1 : 0 }}
        transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
      />
    </motion.div>
  );
}
