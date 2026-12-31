import { AnimatePresence, motion } from 'motion/react';
import { render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { makeTrack } from '../test/fixtures';
import { PlayerIdleMorph } from './PlayerIdleMorph';

afterEach(() => vi.restoreAllMocks());

function buildScene() {
  const dialog = document.createElement('dialog');
  dialog.className = 'player-modal';
  dialog.setAttribute('open', '');
  dialog.innerHTML = `
    <div class="player-normal-view">
      <button class="stage-cover"></button>
      <div class="stage-track"><h3>Silent Signal</h3></div>
      <span class="stage-artist artist-credits">Night Arcade</span>
      <button class="stage-album">Neon Harbor</button>
      <div class="stage-times"><span>0:04</span><span>3:20</span></div>
      <div class="wave-seek"></div>
      <section class="stage-lyrics"><div class="lyrics-panel lyrics-stage"></div></section>
    </div>
    <div class="immersive-stage">
      <div class="idle-cover-wrap"><div class="idle-sleeve"></div></div>
      <div class="idle-credit"><h2>Silent Signal</h2></div>
      <p class="idle-artist">Night Arcade</p>
      <p class="idle-album">Neon Harbor</p>
      <p class="idle-time">0:04 / 3:20</p>
      <div class="idle-progress"></div>
      <div class="lyrics-panel lyrics-cinematic"></div>
    </div>
  `;
  const host = document.createElement('div');
  dialog.append(host);
  document.body.append(dialog);
  const rects: Array<[Element | null, Partial<DOMRect>]> = [
    [dialog.querySelector('.stage-cover'), { left: 60, top: 100, width: 240, height: 240 }],
    [dialog.querySelector('.idle-sleeve'), { left: 400, top: 60, width: 320, height: 320 }],
    [dialog.querySelector('.stage-track h3'), { left: 360, top: 400, width: 180, height: 40 }],
    [dialog.querySelector('.idle-credit h2'), { left: 330, top: 430, width: 240, height: 56 }],
    [dialog.querySelector('.stage-artist'), { left: 370, top: 442, width: 160, height: 22 }],
    [dialog.querySelector('.idle-artist'), { left: 350, top: 492, width: 200, height: 28 }],
    [dialog.querySelector('.stage-album'), { left: 380, top: 466, width: 140, height: 18 }],
    [dialog.querySelector('.idle-album'), { left: 360, top: 524, width: 180, height: 20 }],
    [dialog.querySelector('.stage-times'), { left: 372, top: 560, width: 760, height: 18 }],
    [dialog.querySelector('.idle-time'), { left: 440, top: 620, width: 320, height: 22 }],
    [dialog.querySelector('.wave-seek'), { left: 372, top: 520, width: 760, height: 28 }],
    [dialog.querySelector('.idle-progress'), { left: 140, top: 740, width: 720, height: 3 }],
    [dialog.querySelector('.stage-lyrics'), { left: 372, top: 620, width: 700, height: 320 }],
    [dialog.querySelector('.lyrics-cinematic'), { left: 240, top: 560, width: 420, height: 280 }],
  ];
  for (const [el, rect] of rects) {
    if (!el) throw new Error('scene element missing');
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      right: (rect.left ?? 0) + (rect.width ?? 0),
      bottom: (rect.top ?? 0) + (rect.height ?? 0),
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
      ...rect,
    } as DOMRect);
  }
  return { dialog, host };
}

it('flies shared elements from the normal stage into the idle scene', async () => {
  const { dialog, host } = buildScene();
  const view = render(<PlayerIdleMorph track={makeTrack()} cue={null} time={4} duration={200} />, {
    container: host,
  });
  try {
    await waitFor(() =>
      expect(host.querySelector('.player-idle-morph-piece--cover')).toBeInTheDocument(),
    );
    expect(dialog).toHaveClass('idle-morph-flight');
    expect(host.querySelector('.player-idle-morph-piece--title')).toBeInTheDocument();
    expect(host.querySelector('.player-idle-morph-piece--artist')).toBeInTheDocument();
    expect(host.querySelector('.player-idle-morph-piece--album')).toBeInTheDocument();
    expect(host.querySelector('.player-idle-morph-piece--times')).toBeInTheDocument();
    expect(host.querySelector('.player-idle-morph-piece--progress')).toBeInTheDocument();
    expect(host.querySelector('.player-idle-morph-piece--lyrics')).toBeInTheDocument();
    expect(host.querySelector('.player-idle-morph')).toHaveAttribute('aria-hidden', 'true');
    await waitFor(() => expect(dialog).not.toHaveClass('idle-morph-flight'), { timeout: 2000 });
  } finally {
    view.unmount();
    dialog.remove();
  }
});

it('flies the elements back when the player wakes', async () => {
  const { dialog, host } = buildScene();
  const scene = (show: boolean) => (
    <AnimatePresence>
      {show && (
        <motion.div key="morph" exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
          <PlayerIdleMorph track={makeTrack()} cue={null} time={4} duration={200} />
        </motion.div>
      )}
    </AnimatePresence>
  );
  const view = render(scene(true), { container: host });
  try {
    await waitFor(() =>
      expect(host.querySelector('.player-idle-morph-piece--cover')).not.toBeNull(),
    );
    await waitFor(() => expect(dialog).not.toHaveClass('idle-morph-flight'), { timeout: 2000 });
    view.rerender(scene(false));
    await waitFor(() =>
      expect(host.querySelector('.player-idle-morph-piece--cover')).toBeInTheDocument(),
    );
    expect(dialog).toHaveClass('idle-morph-flight');
  } finally {
    view.unmount();
    dialog.remove();
  }
});
