import { useLayoutEffect, useState, type RefObject } from 'react';
import { motion, useIsPresent } from 'motion/react';

type Colors = { from: string; to: string };

/** Cross-fade the player's actual surfaces along with the geometry. */
export function PlayerMorphBackground({ barRef }: { barRef: RefObject<HTMLElement | null> }) {
  const present = useIsPresent();
  const [colors, setColors] = useState<Colors | null>(null);
  useLayoutEffect(() => {
    const dialog = document.querySelector<HTMLElement>('dialog.player-modal');
    const bar = barRef.current;
    if (!dialog || !bar || dialog.classList.contains('has-youtube-video')) return;
    // Remove the override while measuring the real destination, including the current palette.
    dialog.classList.remove('player-background-morphing');
    const from = getComputedStyle(bar).backgroundColor;
    const to = getComputedStyle(dialog).backgroundColor;
    setColors({ from, to });
    dialog.classList.add('player-background-morphing');
    return () => {
      dialog.classList.remove('player-background-morphing');
    };
  }, [barRef, present]);
  if (!colors) return null;
  return (
    <motion.div
      aria-hidden="true"
      className="player-morph-background"
      initial={{ backgroundColor: colors.from }}
      animate={{ backgroundColor: present ? colors.to : colors.from }}
      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
      onAnimationComplete={() => {
        if (present)
          document
            .querySelector('dialog.player-modal')
            ?.classList.remove('player-background-morphing');
      }}
    />
  );
}
