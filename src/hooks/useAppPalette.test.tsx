import { MotionPreference } from '../ui/motion';
import type { ReactNode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAppPalette } from './useAppPalette';
vi.mock('./useArtworkColor', () => ({
  useArtworkColor: (artwork?: string) =>
    artwork ? { '--art-hue': artwork === 'red' ? 10 : 220, '--art-saturation': '30%' } : {},
}));
afterEach(() => {
  Reflect.deleteProperty(document, 'startViewTransition');
  delete document.documentElement.dataset.paletteReveal;
  document.documentElement.style.removeProperty('--wave-hue');
  document.documentElement.style.removeProperty('--wave-saturation');
  document.querySelectorAll('.test-palette-player').forEach((node) => node.remove());
});
function player(className = 'player-bar') {
  const element = document.createElement('div');
  element.className = `${className} test-palette-player`;
  element.getBoundingClientRect = () => ({
    left: 100,
    top: 400,
    right: 300,
    bottom: 460,
    width: 200,
    height: 60,
    x: 100,
    y: 400,
    toJSON: () => ({}),
  });
  document.body.append(element);
  return element;
}
it('ignores stale palette callbacks after rapid track/pause changes', () => {
  player();
  const updates: (() => void)[] = [],
    skip = vi.fn();
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: (update: () => void) => {
      updates.push(update);
      return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: skip };
    },
  });
  const { rerender } = renderHook(({ artwork }: { artwork?: string }) => useAppPalette(artwork), {
    initialProps: { artwork: 'red' as string | undefined },
  });
  rerender({ artwork: 'blue' });
  rerender({ artwork: undefined });
  act(() => {
    updates.at(-1)!();
    updates[1]();
    updates[0]();
  });
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('226');
  expect(skip).toHaveBeenCalled();
});
it('interpolates the palette through the real overlap without a view transition per frame', () => {
  const start = vi.fn();
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  const hook = renderHook(
    ({ progress }) => useAppPalette('blue', { from: { artwork: 'red' }, progress, seconds: 4 }),
    { initialProps: { progress: 0 } },
  );
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('10.000');
  hook.rerender({ progress: 0.5 });
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('295.000');
  expect(document.documentElement.dataset.paletteTransition).toBe('mix');
  hook.rerender({ progress: 1 });
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('220');
  expect(start).not.toHaveBeenCalled();
  hook.unmount();
  expect(document.documentElement.dataset.paletteTransition).toBeUndefined();
});
it('uses the current displayed palette until outgoing artwork has decoded', () => {
  document.documentElement.style.setProperty('--wave-hue', '80');
  document.documentElement.style.setProperty('--wave-saturation', '40%');
  renderHook(() => useAppPalette('blue', { from: {}, progress: 0, seconds: 4 }));
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('80.000');
});

it('honors motion opt-out during overlap and persists the final palette without an extra reveal', () => {
  const start = vi.fn();
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  const hook = renderHook(
    ({ mixing }) =>
      useAppPalette(
        'blue',
        mixing ? { from: { artwork: 'red' }, progress: 0.3, seconds: 4 } : null,
      ),
    {
      initialProps: { mixing: true },
      wrapper: ({ children }: { children: ReactNode }) => (
        <MotionPreference.Provider value={false}>{children}</MotionPreference.Provider>
      ),
    },
  );
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('220');
  expect(document.documentElement.dataset.paletteTransition).toBeUndefined();
  hook.rerender({ mixing: false });
  expect(JSON.parse(localStorage.getItem('wave-palette')!)).toEqual({
    hue: 220,
    saturation: '30%',
  });
  expect(start).not.toHaveBeenCalled();
});

it('starts a colour reveal at the player and does not invent an origin when absent', () => {
  const start = vi.fn((update: () => void) => {
    update();
    return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: vi.fn() };
  });
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  const bar = player();
  const hook = renderHook(({ artwork }) => useAppPalette(artwork), {
    initialProps: { artwork: 'red' },
  });
  expect(start).toHaveBeenCalledTimes(1);
  expect(document.documentElement.style.getPropertyValue('--palette-origin-x')).toBe('200px');
  expect(document.documentElement.style.getPropertyValue('--palette-origin-y')).toBe('460px');
  expect(
    parseFloat(document.documentElement.style.getPropertyValue('--palette-radius')),
  ).toBeGreaterThan(0);
  bar.remove();
  hook.rerender({ artwork: 'blue' });
  expect(start).toHaveBeenCalledTimes(1);
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('220');
});

it('reveals default blue by retracting towards the player when playback pauses', () => {
  player();
  const start = vi.fn((update: () => void) => {
    update();
    return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: vi.fn() };
  });
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  const hook = renderHook(
    ({ artwork, returning }: { artwork?: string; returning: boolean }) =>
      useAppPalette(artwork, null, returning),
    {
      initialProps: { artwork: 'red' as string | undefined, returning: false },
    },
  );
  expect(document.documentElement.style.getPropertyValue('--palette-origin-y')).toBe('460px');
  hook.rerender({ artwork: undefined, returning: true });
  expect(document.documentElement.style.getPropertyValue('--palette-origin-y')).toBe('460px');
  expect(document.documentElement.dataset.paletteReveal).toBe('return');
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('226');
});

it('returns to standard colors when artwork colors are disabled, even during a mix, and restores them when enabled', () => {
  const hook = renderHook(
    ({ enabled }) =>
      useAppPalette(
        'blue',
        { from: { artwork: 'red' }, progress: 0.5, seconds: 4 },
        false,
        enabled,
      ),
    { initialProps: { enabled: true } },
  );
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('295.000');
  hook.rerender({ enabled: false });
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('226');
  expect(document.documentElement.dataset.paletteTransition).toBeUndefined();
  expect(JSON.parse(localStorage.getItem('wave-palette')!).hue).toBe(226);
  hook.rerender({ enabled: true });
  expect(document.documentElement.style.getPropertyValue('--wave-hue')).toBe('295.000');
});

it('reveals palette changes from the expanded player bottom and the sidebar right edge', () => {
  const shell = document.createElement('div');
  shell.className = 'has-wide-rail test-palette-player';
  document.body.append(shell);
  const bar = player();
  shell.append(bar);
  bar.getBoundingClientRect = () => ({
    left: 0,
    top: 100,
    right: 250,
    bottom: 700,
    width: 250,
    height: 600,
    x: 0,
    y: 100,
    toJSON: () => ({}),
  });
  const start = vi.fn((update: () => void) => {
    update();
    return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: vi.fn() };
  });
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  const hook = renderHook(({ artwork }) => useAppPalette(artwork), {
    initialProps: { artwork: 'red' },
  });
  expect(document.documentElement.style.getPropertyValue('--palette-origin-x')).toBe('250px');
  expect(document.documentElement.style.getPropertyValue('--palette-origin-y')).toBe('400px');
  const dialog = document.createElement('dialog');
  dialog.className = 'player-modal test-palette-player';
  dialog.setAttribute('open', '');
  dialog.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: 800,
    bottom: 600,
    width: 800,
    height: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  document.body.append(dialog);
  hook.rerender({ artwork: 'blue' });
  expect(document.documentElement.style.getPropertyValue('--palette-origin-x')).toBe('400px');
  expect(document.documentElement.style.getPropertyValue('--palette-origin-y')).toBe('600px');
});
