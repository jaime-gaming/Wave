import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { usePlaybackExclusivity } from './usePlaybackExclusivity';

afterEach(() => vi.unstubAllGlobals());
it('hands off only to a newer claim and can take playback back, even without BroadcastChannel', () => {
  vi.stubGlobal('BroadcastChannel', undefined);
  const interrupted = vi.fn();
  const view = renderHook(({ playing }) => usePlaybackExclusivity(playing, interrupted), {
    initialProps: { playing: true },
  });
  const own = JSON.parse(localStorage.getItem('wave-playing-tab-v1')!);
  const send = (value: unknown) =>
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'wave-playing-tab-v1', newValue: JSON.stringify(value) }),
    );
  act(() => send({ id: 'other', time: own.time - 1 }));
  expect(interrupted).not.toHaveBeenCalled();
  act(() => send({ id: 'other', time: own.time + 1 }));
  expect(interrupted).toHaveBeenCalledTimes(1);
  act(() => send({ id: 'other', time: own.time + 1 }));
  expect(interrupted).toHaveBeenCalledTimes(1);
  view.rerender({ playing: false });
  view.rerender({ playing: true });
  const next = JSON.parse(localStorage.getItem('wave-playing-tab-v1')!);
  expect(next.time).toBeGreaterThan(own.time);
  act(() => send({ id: 'other', time: next.time + 1 }));
  expect(interrupted).toHaveBeenCalledTimes(2);
});
