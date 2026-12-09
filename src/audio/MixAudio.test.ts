import { sourceEnvelope } from './sourceEnvelope';
import { handoverGains } from '../domain/mixPlanner';
vi.mock('./sourceEnvelope', () => ({ sourceEnvelope: vi.fn().mockResolvedValue(undefined) }));
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { MixAudio } from './MixAudio';
let elements: HTMLAudioElement[], engine: MixAudio;
const callbacks = () => ({
  time: vi.fn(),
  duration: vi.fn(),
  buffering: vi.fn(),
  ended: vi.fn(),
  error: vi.fn(),
  tick: vi.fn(),
  warning: vi.fn(),
  reset: vi.fn(),
});
beforeEach(() => {
  vi.mocked(sourceEnvelope).mockResolvedValue(undefined);
  vi.useFakeTimers();
  elements = [];
  vi.stubGlobal(
    'Audio',
    class {
      constructor() {
        const element = document.createElement('audio');
        Object.defineProperty(element, 'duration', { value: 4, writable: true });
        Object.defineProperty(element, 'readyState', { value: 4, writable: true });
        elements.push(element);
        return element;
      }
    },
  );
});
afterEach(() => {
  engine?.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('overlaps two native sources, advances their identity and applies complementary gains', async () => {
  const events = callbacks();
  engine = new MixAudio(events);
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  await engine.play();
  engine.prepare(b);
  elements[0].currentTime = 2;
  const started = vi.fn();
  engine.transition(b, 2, () => true, started);
  await Promise.resolve();
  expect(started).toHaveBeenCalledOnce();
  expect(engine.element).toBe(elements[1]);
  expect(engine.transitioning).toBe(true);
  expect(engine.outgoingBlob).toBe(a);
  elements[1].currentTime = 1;
  vi.advanceTimersByTime(1000);
  expect(elements[0].volume).toBeCloseTo(0.5);
  expect(elements[1].volume).toBeCloseTo(0.5);
  engine.setVolume(0.37);
  expect(elements[0].volume + elements[1].volume).toBeCloseTo(0.37);
  engine.setVolume(0);
  expect(elements.map((element) => element.volume)).toEqual([0, 0]);
  expect(elements.every((element) => element.muted)).toBe(true);
  engine.setVolume(0.37);
  elements[1].currentTime = 2;
  vi.advanceTimersByTime(1000);
  expect(engine.transitioning).toBe(false);
  expect(elements[0].hasAttribute('src')).toBe(false);
  expect(elements[1].volume).toBeCloseTo(0.37);
});
it('keeps the song on the native element when the audio context cannot run', async () => {
  const context = {
    state: 'suspended',
    currentTime: 0,
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    createMediaElementSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowshelf',
      frequency: { value: 0 },
      gain: { value: 0, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: { value: 1, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    resume: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
  };
  vi.stubGlobal('AudioContext', function AudioContext() {
    return context;
  });
  engine = new MixAudio(callbacks());
  engine.setMixEnabled(true);

  expect(context.createMediaElementSource).not.toHaveBeenCalled();
  engine.load(new Blob(['a']));
  await engine.play();
  expect(context.createMediaElementSource).not.toHaveBeenCalled();
  expect(elements[0].volume).toBe(1);
  expect(elements[0].muted).toBe(false);
});

it('routes through the graph only once the context is running', async () => {
  const context = {
    state: 'suspended',
    currentTime: 0,
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    createMediaElementSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowshelf',
      frequency: { value: 0 },
      gain: { value: 0, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: { value: 1, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    resume: vi.fn(async () => {
      context.state = 'running';
    }),
    close: vi.fn(async () => undefined),
  };
  vi.stubGlobal('AudioContext', function AudioContext() {
    return context;
  });
  engine = new MixAudio(callbacks());
  engine.setMixEnabled(true);
  engine.load(new Blob(['a']));
  await engine.play();
  expect(context.resume).toHaveBeenCalled();
  expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
});

it('cancels the outgoing tail on seek/pause and revokes all source URLs on destruction', async () => {
  engine = new MixAudio(callbacks());
  engine.load(new Blob(['a']));
  await engine.play();
  const next = new Blob(['b']);
  engine.prepare(next);
  elements[0].currentTime = 2;
  engine.transition(
    next,
    2,
    () => true,
    () => {},
  );
  await Promise.resolve();
  engine.seek(1);
  expect(engine.transitioning).toBe(false);
  expect(elements[0].hasAttribute('src')).toBe(false);
  expect(engine.element.currentTime).toBe(1);
  expect(engine.element.volume).toBe(1);
  engine.pause();
  engine.destroy();
  expect(elements.every((element) => !element.hasAttribute('src'))).toBe(true);
  expect(URL.revokeObjectURL).toHaveBeenCalled();
});
it('does not advance for rejected incoming playback and falls back to ordinary transitions', async () => {
  const events = callbacks();
  engine = new MixAudio(events);
  engine.load(new Blob(['a']));
  await engine.play();
  const next = new Blob(['b']);
  engine.prepare(next);
  elements[0].currentTime = 2;
  elements[1].play = vi.fn().mockRejectedValue(new DOMException('Blocked', 'NotAllowedError'));
  const started = vi.fn();
  engine.transition(next, 2, () => true, started);
  await Promise.resolve();
  await Promise.resolve();
  expect(started).not.toHaveBeenCalled();
  expect(engine.element).toBe(elements[0]);
  expect(engine.element.volume).toBe(1);
  expect(events.warning).toHaveBeenCalledOnce();
});
it('discards a pending transition when the queue changes or playback is paused', async () => {
  engine = new MixAudio(callbacks());
  engine.load(new Blob(['a']));
  await engine.play();
  const next = new Blob(['b']);
  engine.prepare(next);
  elements[0].currentTime = 2;
  const started = vi.fn();
  engine.transition(next, 2, () => false, started);
  await Promise.resolve();
  expect(started).not.toHaveBeenCalled();
  expect(engine.element).toBe(elements[0]);
  engine.transition(next, 2, () => true, started);
  engine.pause();
  await Promise.resolve();
  expect(started).not.toHaveBeenCalled();
});
it('ignores outgoing ended/errors and switches current lyric clock to the incoming element', async () => {
  const events = callbacks();
  engine = new MixAudio(events);
  engine.load(new Blob(['a']));
  await engine.play();
  const next = new Blob(['b']);
  engine.prepare(next);
  elements[0].currentTime = 2;
  engine.transition(
    next,
    2,
    () => true,
    () => {},
  );
  await Promise.resolve();
  elements[0].dispatchEvent(new Event('ended'));
  elements[0].dispatchEvent(new Event('error'));
  expect(events.ended).not.toHaveBeenCalled();
  expect(events.error).not.toHaveBeenCalled();
  elements[1].currentTime = 0.25;
  elements[1].dispatchEvent(new Event('timeupdate'));
  expect(events.time).toHaveBeenLastCalledWith(0.25);
});
it('uses peak-safe complementary gains and reports real mix progress, clearing it on cancellation', async () => {
  const events = { ...callbacks(), blend: vi.fn() };
  engine = new MixAudio(events);
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  await engine.play();
  engine.prepare(b);
  elements[0].currentTime = 2;
  engine.transition(
    b,
    2,
    () => true,
    () => {},
  );
  await Promise.resolve();
  elements[1].currentTime = 0.5;
  vi.advanceTimersByTime(500);
  expect(elements[1].volume).toBeCloseTo(
    Math.sin(Math.PI / 8) / (Math.sin(Math.PI / 8) + Math.cos(Math.PI / 8)),
  );
  expect(elements[0].volume).toBeCloseTo(
    Math.cos(Math.PI / 8) / (Math.sin(Math.PI / 8) + Math.cos(Math.PI / 8)),
  );
  expect(elements[0].volume + elements[1].volume).toBeCloseTo(1);
  expect(events.blend).toHaveBeenLastCalledWith(
    expect.objectContaining({ outgoing: a, incoming: b, seconds: 2, progress: expect.any(Number) }),
  );
  engine.pause();
  expect(events.blend).toHaveBeenLastCalledWith(null);
});
it('a stale incoming play resolution cannot pause a newer transition on the same deck', async () => {
  engine = new MixAudio(callbacks());
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  await engine.play();
  engine.prepare(b);
  elements[0].currentTime = 2;
  let oldResolve!: () => void, newResolve!: () => void;
  vi.spyOn(elements[1], 'play')
    .mockImplementationOnce(() => new Promise<void>((r) => (oldResolve = r)))
    .mockImplementationOnce(() => new Promise<void>((r) => (newResolve = r)));
  const pause = vi.spyOn(elements[1], 'pause'),
    oldStarted = vi.fn(),
    newStarted = vi.fn();
  engine.transition(b, 2, () => true, oldStarted);
  engine.cancelTransition();
  const pauses = pause.mock.calls.length;
  engine.transition(b, 2, () => true, newStarted);
  oldResolve();
  await Promise.resolve();
  expect(pause).toHaveBeenCalledTimes(pauses);
  expect(oldStarted).not.toHaveBeenCalled();
  newResolve();
  await Promise.resolve();
  expect(newStarted).toHaveBeenCalledOnce();
  expect(engine.element).toBe(elements[1]);
});
it('an obsolete play rejection cannot cancel a fresh play intent', async () => {
  engine = new MixAudio(callbacks());
  engine.load(new Blob(['a']));
  let rejectOld!: (e: Error) => void;
  vi.spyOn(elements[0], 'play')
    .mockImplementationOnce(() => new Promise<void>((_, reject) => (rejectOld = reject)))
    .mockResolvedValue(undefined);
  const stale = engine.play();
  await Promise.resolve(); // Let the first request reach the media element.
  engine.pause();
  await engine.play();
  rejectOld(new DOMException('Old request', 'NotAllowedError'));
  await expect(stale).resolves.toBeUndefined();
  const b = new Blob(['b']);
  engine.prepare(b);
  elements[0].currentTime = 2;
  const started = vi.fn();
  engine.transition(b, 2, () => true, started);
  await Promise.resolve();
  expect(started).toHaveBeenCalledOnce();
});

it('keeps analysed intros and endings with the original native blobs', async () => {
  const values = new Float32Array(200);
  values.fill(0.1, 20, 180);
  vi.mocked(sourceEnvelope).mockResolvedValue({ step: 0.1, values });
  const events = { ...callbacks(), blend: vi.fn() };
  engine = new MixAudio(events);
  const a = new Blob(['original a']),
    b = new Blob(['original b']);
  engine.load(a);
  Object.defineProperty(elements[0], 'duration', { value: 20 });
  engine.setMixEnabled(true);
  await engine.play();
  engine.prepare(b);
  Object.defineProperty(elements[1], 'duration', { value: 20 });
  elements[1].dispatchEvent(new Event('loadedmetadata'));
  await Promise.resolve();
  elements[0].currentTime = 16.2;
  expect(engine.mixRemaining).toBeCloseTo(3.8);
  engine.transition(
    b,
    2,
    () => true,
    () => {},
  );
  await Promise.resolve();
  expect(elements[1].currentTime).toBeCloseTo(0);
  expect(engine.active.blob).toBe(b);
  elements[1].currentTime = 0.57;
  vi.advanceTimersByTime(100);
  expect(elements[1].volume).toBeCloseTo(
    handoverGains(0.15).incoming / (handoverGains(0.15).incoming + handoverGains(0.15).outgoing),
  );
  expect(elements.reduce((sum, a) => sum + a.volume, 0)).toBeCloseTo(1);
  expect(events.time).toHaveBeenLastCalledWith(0.57);
  expect(events.blend).toHaveBeenLastCalledWith(
    expect.objectContaining({ progress: expect.closeTo(0.15), outgoing: a, incoming: b }),
  );
  engine.pause();
  engine.setMixEnabled(false);
  expect(engine.mixRemaining).toBeCloseTo(19.43);
});

it('executes a beat-matched plan at the tempo the song was recorded at', async () => {
  const events = { ...callbacks(), blend: vi.fn() };
  vi.mocked(sourceEnvelope).mockResolvedValue(undefined);
  engine = new MixAudio(events);
  const a = new Blob(['song a']),
    b = new Blob(['song b']);
  engine.load(a);
  Object.defineProperty(elements[0], 'duration', { value: 30 });
  engine.setMixEnabled(true);
  await engine.play();
  engine.prepare(b);
  Object.defineProperty(elements[1], 'duration', { value: 30 });
  elements[1].dispatchEvent(new Event('loadedmetadata'));
  await Promise.resolve();

  elements[0].currentTime = 26;
  engine.transitionWithPlan(
    b,
    {
      mode: 'beatmatched',
      seconds: 4,
      startAt: 26,
      cue: 12.5,
      bassSwapAt: 0.5,
      bars: 8,
      phaseAligned: true,
      notes: [],
    },
    () => true,
    () => {},
  );
  await Promise.resolve();

  expect(elements[1].currentTime).toBeCloseTo(12.5);
  expect(elements[1].playbackRate).toBe(1);
  expect(elements[1].volume).toBeCloseTo(0);

  elements[1].currentTime = 14.5;
  vi.advanceTimersByTime(100);
  expect(elements[0].volume + elements[1].volume).toBeCloseTo(1, 4);
  expect(events.blend).toHaveBeenLastCalledWith(
    expect.objectContaining({ incoming: b, outgoing: a }),
  );

  elements[1].currentTime = 16.5;
  vi.advanceTimersByTime(100);
  expect(elements[1].playbackRate).toBe(1);
});

it('ignores a cut plan instead of joining two songs abruptly', async () => {
  const events = { ...callbacks(), blend: vi.fn() };
  engine = new MixAudio(events);
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  engine.setMixEnabled(true);
  await engine.play();
  engine.prepare(b);
  elements[1].dispatchEvent(new Event('loadedmetadata'));
  await Promise.resolve();
  engine.transitionWithPlan(
    b,
    {
      mode: 'cut',
      seconds: 0,
      startAt: 0,
      cue: 0,
      bassSwapAt: 0.5,
      bars: 0,
      phaseAligned: false,
      notes: [],
    },
    () => true,
    () => {},
  );
  await Promise.resolve();
  expect(engine.transitioning).toBe(false);
});

it("reports analysed tempo without ever changing a deck's speed", () => {
  engine = new MixAudio(callbacks());
  const blob = new Blob(['x']);
  engine.setAnalysis(blob, {
    duration: 200,
    frameSeconds: 0.02,
    beats: { bpm: 126, offset: 0, confidence: 0.9 },
    trimmed: { start: 0, end: 200 },
    segments: [],
    vocals: [],
    profile: { bass: 0.3, low: 0.2, mid: 0.3, high: 0.2 },
    peak: 0.9,
  });
  expect(engine.analysisFor(blob)?.beats.bpm).toBe(126);
  expect(engine.analysisFor(undefined)).toBeUndefined();
});

it('moves the low end and closes the outgoing top when a mix is possible', async () => {
  const param = () => {
    const value = {
      value: 0,
      targets: [] as number[],
      setTargetAtTime(v: number) {
        this.value = v;
        this.targets.push(v);
      },
    };
    return value;
  };
  const node = () => ({ connect: () => undefined, disconnect: () => undefined });
  const filters: {
    type: string;
    frequency: ReturnType<typeof param>;
    gain: ReturnType<typeof param>;
  }[] = [];
  const context = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    destination: node(),
    createMediaElementSource: () => node(),
    createBiquadFilter: () => {
      const filter = { ...node(), type: 'lowpass', frequency: param(), gain: param() };
      filters.push(filter);
      return filter;
    },
    createGain: () => ({ ...node(), gain: param() }),
    resume: async () => undefined,
    close: async () => undefined,
  };
  vi.stubGlobal('AudioContext', function AudioContext() {
    return context;
  });
  engine = new MixAudio(callbacks());
  const a = new Blob(['first']),
    b = new Blob(['second']);
  engine.load(a);
  Object.defineProperty(elements[0], 'duration', { value: 30 });
  engine.setMixEnabled(true);
  await engine.play();
  engine.prepare(b);
  Object.defineProperty(elements[1], 'duration', { value: 30 });
  elements[1].dispatchEvent(new Event('loadedmetadata'));
  await Promise.resolve();
  expect(filters.length).toBeGreaterThanOrEqual(6);
  const [outShelf, outAir, outMid, inShelf, inAir, inMid] = filters;
  expect(outShelf.type).toBe('lowshelf');
  expect(outMid.type).toBe('peaking');
  expect(inAir.type).toBe('lowpass');

  elements[0].currentTime = 26;
  engine.transition(
    b,
    4,
    () => true,
    () => {},
  );
  await Promise.resolve();
  elements[1].currentTime = 2;
  vi.advanceTimersByTime(100);

  expect(outShelf.gain.value).toBeLessThan(-10);
  expect(inShelf.gain.value).toBeGreaterThan(-10);

  expect(outMid.gain.value).toBeLessThan(-1);
  expect(outAir.frequency.value).toBeLessThan(20_000);

  expect(inAir.frequency.value).toBe(20_000);
  expect(inMid.gain.value).toBe(0);

  elements[1].currentTime = 6;
  vi.advanceTimersByTime(100);
  expect(inAir.frequency.value).toBe(20_000);
  expect(inShelf.gain.value).toBe(0);
  expect(inMid.gain.value).toBe(0);
});

it('keeps the arriving song silent while the blend is still being set up', async () => {
  const gains: { value: number }[] = [];
  const context = {
    state: 'suspended',
    currentTime: 0,
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    createMediaElementSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowshelf',
      frequency: { value: 0 },
      gain: { value: 0, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createGain: vi.fn(() => {
      const gain = { value: 1, setTargetAtTime: vi.fn() };
      gains.push(gain);
      return { gain, connect: vi.fn(), disconnect: vi.fn() };
    }),
    createStereoPanner: vi.fn(() => ({
      pan: { value: 0, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    resume: vi.fn(async () => {
      context.state = 'running';
    }),
    close: vi.fn(async () => undefined),
  };
  vi.stubGlobal('AudioContext', function AudioContext() {
    return context;
  });
  engine = new MixAudio(callbacks());
  engine.setMixEnabled(true);
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  await engine.play();
  engine.prepare(b);

  let release: () => void = () => {};
  elements[1].play = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  elements[0].currentTime = 2;
  engine.transition(
    b,
    2,
    () => true,
    () => {},
  );
  await Promise.resolve();
  vi.advanceTimersByTime(200);

  expect(gains.length).toBeGreaterThanOrEqual(2);

  expect(gains[gains.length - 2].value).toBe(0);
  expect(elements[1].volume).toBe(1);
  release();
  await Promise.resolve();
  await Promise.resolve();
  expect(engine.transitioning).toBe(true);
});

it('never resets a live deck gain on resume and bounds the summed level across the whole mix', async () => {
  const gains: { value: number }[] = [];
  const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  vi.stubGlobal('AudioContext', function () {
    return {
      state: 'running',
      currentTime: 0,
      destination: node(),
      resume: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      createMediaElementSource: () => node(),
      createBiquadFilter: () => ({ ...node(), frequency: param(), gain: param() }),
      createGain: () => {
        const gain = param();
        gains.push(gain);
        return { ...node(), gain };
      },
    };
  });
  engine = new MixAudio(callbacks());
  engine.setMixEnabled(true);
  const a = new Blob(['first']),
    b = new Blob(['second']);
  engine.load(a);
  await engine.play();
  engine.prepare(b);
  elements[0].currentTime = 2;
  engine.transition(
    b,
    2,
    () => true,
    () => {},
  );
  await Promise.resolve();
  elements[1].currentTime = 0.5;
  vi.advanceTimersByTime(100);
  const before = gains.map((gain) => gain.value);
  await engine.resumeAudio();
  expect(gains.map((gain) => gain.value)).toEqual(before);
  for (let i = 26; i <= 100; i++) {
    elements[1].currentTime = i / 50;
    vi.advanceTimersByTime(20);
    expect(
      gains.filter((_, index) => index % 2 === 0).reduce((sum, gain) => sum + gain.value, 0),
    ).toBeLessThanOrEqual(1.00001);
  }
});

it('softens a repeat with a short bounded attack, independently of Mix', async () => {
  engine = new MixAudio(callbacks());
  engine.load(new Blob(['repeat']));
  engine.setVolume(0.4);
  elements[0].currentTime = 3;
  await engine.restart();
  expect(elements[0].currentTime).toBe(0);
  expect(elements[0].volume).toBe(0);
  vi.advanceTimersByTime(100);
  expect(elements[0].volume).toBeGreaterThan(0);
  expect(elements[0].volume).toBeLessThan(0.4);
  vi.advanceTimersByTime(200);
  expect(elements[0].volume).toBeCloseTo(0.4);
});

it('overlaps a repeat with the same recording and respects the trimmed opening even with Mix off', async () => {
  const started = vi.fn();
  engine = new MixAudio(callbacks());
  const blob = new Blob(['same recording']);
  engine.setBounds(blob, { start: 0.5, end: 4 });
  engine.load(blob);
  engine.setVolume(0.4);
  await engine.play();
  engine.prepare(blob);
  elements[0].currentTime = 3.25;
  engine.repeatTransition(() => true, started);
  await Promise.resolve();
  expect(started).toHaveBeenCalledOnce();
  expect(engine.element).toBe(elements[1]);
  expect(elements[1].currentTime).toBe(0.5);
  expect(engine.transitioning).toBe(true);
  for (let i = 0; i <= 40; i++) {
    elements[1].currentTime = 0.5 + i / 50;
    vi.advanceTimersByTime(20);
    expect(elements[0].volume + elements[1].volume).toBeLessThanOrEqual(0.40001);
  }
  expect(elements[0].paused).toBe(true);
  expect(engine.transitioning).toBe(false);
});

it('starts a mix reliably even when the buffered spare deck is at HAVE_METADATA (readyState 1)', async () => {
  const started = vi.fn();
  engine = new MixAudio(callbacks());
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  await engine.play();
  engine.prepare(b);
  Object.defineProperty(elements[1], 'readyState', { value: 1, writable: true });
  elements[0].currentTime = 2;
  engine.transition(b, 2, () => true, started);
  await Promise.resolve();
  expect(started).toHaveBeenCalledOnce();
  expect(engine.transitioning).toBe(true);
  expect(engine.element).toBe(elements[1]);
});

it('does not interrupt or re-seek an active transitioning incoming deck when play() is called on jump', async () => {
  engine = new MixAudio(callbacks());
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.setBounds(b, { start: 1.5, end: 4 });
  engine.load(a);
  await engine.play();
  engine.prepare(b);
  elements[0].currentTime = 2;
  engine.transition(
    b,
    2,
    () => true,
    () => {},
  );
  await Promise.resolve();
  const playSpy = vi.spyOn(elements[1], 'play');
  playSpy.mockClear();
  elements[1].currentTime = 0.1;
  Object.defineProperty(elements[1], 'paused', { value: false, configurable: true });
  await engine.play();
  expect(playSpy).not.toHaveBeenCalled();
  expect(elements[1].currentTime).toBeCloseTo(0.1);
  expect(engine.transitioning).toBe(true);
});

it('waits if the incoming song is shorter than the remaining outgoing audio', async () => {
  const events = callbacks();
  engine = new MixAudio(events);
  const a = new Blob(['long']),
    b = new Blob(['short']);
  engine.load(a);
  Object.defineProperty(elements[0], 'duration', { value: 20 });
  engine.setMixEnabled(true);
  await engine.play();
  engine.prepare(b);
  Object.defineProperty(elements[1], 'duration', { value: 3 });
  elements[1].dispatchEvent(new Event('loadedmetadata'));
  elements[0].currentTime = 15;
  const started = vi.fn();
  engine.transition(b, 10, () => true, started);
  await Promise.resolve();
  expect(started).not.toHaveBeenCalled();
  expect(engine.element).toBe(elements[0]);
  elements[0].currentTime = 17.5;
  engine.transition(b, 10, () => true, started);
  await Promise.resolve();
  expect(started).toHaveBeenCalledOnce();
  expect(elements[1].currentTime).toBe(0);
});

it('compensates for a delayed start and keeps the planned transition length', async () => {
  const events = { ...callbacks(), blend: vi.fn() };
  engine = new MixAudio(events);
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  Object.defineProperty(elements[0], 'duration', { value: 30 });
  engine.setMixEnabled(true);
  await engine.play();
  engine.prepare(b);
  Object.defineProperty(elements[1], 'duration', { value: 30 });
  let resolvePlay!: () => void;
  elements[1].play = vi.fn(() => new Promise<void>((resolve) => (resolvePlay = resolve)));
  elements[0].currentTime = 20;
  engine.transitionWithPlan(
    b,
    {
      mode: 'beatmatched',
      seconds: 4,
      startAt: 20,
      cue: 5,
      bassSwapAt: 0.5,
      bars: 2,
      phaseAligned: true,
      notes: [],
    },
    () => true,
    () => {},
  );
  elements[0].currentTime = 20.3;
  resolvePlay();
  await Promise.resolve();
  expect(elements[1].currentTime).toBeCloseTo(5.3);
  elements[1].currentTime = 7.15;
  vi.advanceTimersByTime(100);
  expect(events.blend).toHaveBeenLastCalledWith(
    expect.objectContaining({ seconds: expect.closeTo(3.7), progress: expect.closeTo(0.5) }),
  );
});

it('abandons a delayed planned transition without interrupting the outgoing song', async () => {
  engine = new MixAudio(callbacks());
  const a = new Blob(['a']),
    b = new Blob(['b']);
  engine.load(a);
  Object.defineProperty(elements[0], 'duration', { value: 30 });
  engine.setMixEnabled(true);
  await engine.play();
  engine.prepare(b);
  Object.defineProperty(elements[1], 'duration', { value: 30 });
  let resolvePlay!: () => void;
  elements[1].play = vi.fn(() => new Promise<void>((resolve) => (resolvePlay = resolve)));
  elements[0].currentTime = 20;
  const started = vi.fn();
  engine.transitionWithPlan(
    b,
    {
      mode: 'beatmatched',
      seconds: 4,
      startAt: 20,
      cue: 5,
      bassSwapAt: 0.5,
      bars: 2,
      phaseAligned: true,
      notes: [],
    },
    () => true,
    started,
  );
  elements[0].currentTime = 21.5;
  resolvePlay();
  await Promise.resolve();
  expect(started).not.toHaveBeenCalled();
  expect(engine.active.blob).toBe(a);
  expect(engine.transitioning).toBe(false);
});

it('does not start a stale play after asynchronous routing is interrupted', async () => {
  let resume!: () => void;
  const context = {
    state: 'suspended',
    currentTime: 0,
    destination: {},
    resume: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resume = resolve;
        }),
    ),
    close: vi.fn(async () => undefined),
  };
  vi.stubGlobal('AudioContext', function AudioContext() {
    return context;
  });
  engine = new MixAudio(callbacks());
  engine.setMixEnabled(true);
  engine.load(new Blob(['a']));
  const pending = engine.play();
  engine.pause();
  resume();
  await pending;
  expect(elements[0].play).not.toHaveBeenCalled();
});

it('refuses invalid transition clocks without switching or silencing either deck', async () => {
  engine = new MixAudio(callbacks());
  const next = new Blob(['next']);
  engine.load(new Blob(['first']));
  await engine.play();
  engine.prepare(next);
  elements[0].currentTime = 2;
  const started = vi.fn();
  for (const seconds of [NaN, Infinity, 0, -1])
    engine.transition(next, seconds, () => true, started);
  await Promise.resolve();
  expect(started).not.toHaveBeenCalled();
  expect(engine.element).toBe(elements[0]);
  expect(engine.transitioning).toBe(false);
  expect(elements[0].volume).toBe(1);
});
