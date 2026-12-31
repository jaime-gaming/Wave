import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useListeningHistory } from './useListeningHistory';
import { clearPlays, getPlays } from '../data/listening';
import { makeTrack } from '../test/fixtures';

const track = makeTrack({ id: 'signal', duration: 200 });
const other = makeTrack({ id: 'other', title: 'Other', duration: 200 });

beforeEach(async () => {
  await clearPlays();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup(initial: {
  track?: typeof track;
  playing: boolean;
  duration?: number;
  repeatSerial?: number;
}) {
  let position = 0;
  const readTime = () => position;
  const view = renderHook(
    (props: { track?: typeof track; playing: boolean; duration: number; repeatSerial?: number }) =>
      useListeningHistory({
        track: props.track,
        playing: props.playing,
        duration: props.duration,
        readTime,
        tracks: [track, other],
        repeatSerial: props.repeatSerial,
      }),
    { initialProps: { ...initial, duration: initial.duration ?? 200 } },
  );
  const listen = async (seconds: number) => {
    for (let index = 0; index < seconds; index++) {
      position += 1;
      await act(async () => {
        vi.advanceTimersByTime(1_000);
      });
    }
  };
  return { ...view, listen, setPosition: (value: number) => (position = value) };
}

describe('recording what was listened to', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });

  it('updates one play while listening continues', async () => {
    const { listen } = setup({ track, playing: true });
    await listen(10);
    expect(await getPlays()).toHaveLength(0);
    await listen(25);
    const plays = await getPlays();

    expect(plays).toHaveLength(1);
    expect(plays[0].seconds).toBeGreaterThanOrEqual(30);
    await listen(10);
    await vi.waitFor(async () => expect((await getPlays())[0].seconds).toBeGreaterThanOrEqual(40));
    expect(await getPlays()).toHaveLength(1);
  });

  it('starts fresh after history is cleared during playback', async () => {
    const { listen, result } = setup({ track, playing: true });
    await listen(35);
    await act(async () => {
      await result.current.forget();
    });
    expect(await getPlays()).toHaveLength(0);
    await listen(35);
    await vi.waitFor(async () => expect(await getPlays()).toHaveLength(1));
    expect((await getPlays())[0].seconds).toBeLessThan(35);
  });

  it('counts the first second of a short song', async () => {
    const short = makeTrack({ id: 'short', duration: 8 });
    const { listen, rerender } = setup({ track: short, playing: true, duration: 8 });
    await listen(5);
    rerender({ track: short, playing: false, duration: 8 });
    await vi.waitFor(async () =>
      expect(await getPlays()).toMatchObject([{ trackId: 'short', seconds: 5 }]),
    );
  });

  it('does not round up to the listening threshold', async () => {
    const short = makeTrack({ id: 'short', duration: 8 });
    const { listen, setPosition, rerender } = setup({ track: short, playing: true, duration: 8 });
    await listen(4);
    setPosition(4.7);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    rerender({ track: short, playing: false, duration: 8 });
    expect(await getPlays()).toHaveLength(0);
  });

  it('records the song when it is paused after enough listening', async () => {
    const { listen, rerender } = setup({ track, playing: true });
    await listen(35);
    rerender({ track, playing: false, duration: 200 });
    await vi.waitFor(async () => expect(await getPlays()).toHaveLength(1));
    const plays = await getPlays();
    expect(plays[0]).toMatchObject({ trackId: 'signal', completed: false });
    expect(plays[0].seconds).toBeGreaterThanOrEqual(34);
  });

  it('uses the outgoing song duration when the next song is shorter', async () => {
    const short = makeTrack({ id: 'short', duration: 8 });
    const { listen, rerender } = setup({ track, playing: true });
    await listen(10);
    rerender({ track: short, playing: true, duration: 8 });
    expect(await getPlays()).toHaveLength(0);
  });

  it('accumulates across pauses and keeps a single play after resuming', async () => {
    const { listen, rerender } = setup({ track, playing: true });
    await listen(20);
    rerender({ track, playing: false, duration: 200 });
    expect(await getPlays()).toHaveLength(0);
    rerender({ track, playing: true, duration: 200 });
    await listen(15);
    rerender({ track, playing: false, duration: 200 });
    await vi.waitFor(async () =>
      expect(await getPlays()).toMatchObject([{ trackId: 'signal', seconds: 35 }]),
    );
    rerender({ track, playing: true, duration: 200 });
    await listen(10);
    rerender({ track, playing: false, duration: 200 });
    await vi.waitFor(async () =>
      expect(await getPlays()).toMatchObject([{ trackId: 'signal', seconds: 45 }]),
    );
  });

  it('starts a new listen when the same song repeats', async () => {
    const { listen, rerender, setPosition } = setup({ track, playing: true, repeatSerial: 0 });
    await listen(35);
    setPosition(0);
    rerender({ track, playing: true, duration: 200, repeatSerial: 1 });
    await listen(35);
    rerender({ track, playing: false, duration: 200, repeatSerial: 1 });
    await vi.waitFor(async () => expect(await getPlays()).toHaveLength(2));
  });

  it('leaves no trace of a song that was skipped before the threshold', async () => {
    const { listen, rerender } = setup({ track, playing: true });
    await listen(6);
    rerender({ track: other, playing: true, duration: 200 });
    expect(await getPlays()).toHaveLength(0);
  });

  it('counts a play that ran to the end as completed', async () => {
    const { listen, rerender } = setup({ track, playing: true });
    await listen(60);

    rerender({ track: other, playing: true, duration: 200 });
    await vi.waitFor(async () => expect(await getPlays()).toHaveLength(1));
    const plays = await getPlays();
    expect(plays[0].trackId).toBe('signal');
  });

  it('does not count time that a seek jumped over', async () => {
    const { listen, rerender } = setup({ track, playing: true });
    await listen(4);

    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    rerender({ track, playing: false, duration: 200 });
    expect(await getPlays()).toHaveLength(0);
  });
});
