/** Capture the player parts before the sidebar changes its layout. */
export const RAIL_MORPH_PARTS = [
  '.compact-cover-open',
  '.compact-title-open',
  '.mini-previous',
  '.mini-play',
  '.mini-next',
  '.compact-seek',
  '.compact-modes',
  '.compact-volume',
  '.compact-queue',
] as const;
export type RailBoxes = Map<string, DOMRect> & { background?: string; radius?: string };
export function captureRailParts(): RailBoxes {
  const bar = document.querySelector<HTMLElement>('.player-bar');
  const boxes: RailBoxes = new Map();
  if (bar) {
    // During a reversal the visible surface is the travelling layer, not the
    // transparent destination bar. Capture its current frame to avoid a jump.
    const surface = bar.querySelector<HTMLElement>('.rail-player-surface') ?? bar;
    boxes.set(':surface', surface.getBoundingClientRect());
    const style = getComputedStyle(surface);
    boxes.background = style.backgroundColor;
    boxes.radius = style.borderRadius;
  }
  for (const selector of RAIL_MORPH_PARTS) {
    const box = bar?.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    if (box && box.width && box.height) boxes.set(selector, box);
  }
  return boxes;
}
