/**
 * Regression tests for the crash fixed in e83bd56: turning Fix Volume off
 * while a section envelope from the Fix volume pass was still live made
 * Chromium throw NotSupportedError (setTargetAtTime over an active
 * setValueCurveAtTime curve), which surfaced in the AppError boundary and
 * replaced the settings subtree with the crash screen.
 *
 * These tests drive the engine the player actually uses (MixAudio + the real
 * MixGraph) through the toggle path in the settings effect:
 * `setVolumeFix(blob, 1, undefined)` after playback has already scheduled an
 * envelope. The fake AudioParam models the automation-overlap rules per the
 * Web Audio spec: cancelScheduledValues only cancels events at or after its
 * argument, and any automation scheduled while a curve is live throws.
 *
 * Audio-device changes are exercised through the AudioContext
 * suspend/resume interruption path, which is the closest observable proxy a
 * browser exposes (the web client has no output-device selection API wired -
 * there is no setSinkId call anywhere in the app). OS-level device switching
 * and the native audio engines cannot be executed on this host.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MixAudio } from './MixAudio';
import { sourceEnvelope } from './sourceEnvelope';
import type { VolumeFixSection } from './volumeAnalysis';

vi.mock('./sourceEnvelope', () => ({ sourceEnvelope: vi.fn().mockResolvedValue(undefined) }));

class FakeParam {
  value = 0;
  targets: number[] = [];
  private curve: { start: number; duration: number } | null = null;

  cancelScheduledValues(time = 0) {
    // Per spec, only events at or after `time` are cancelled; a curve that
    // already started before `time` survives. This is what made the original
    // cancelScheduledValues(currentTime) call insufficient.
    if (this.curve && this.curve.start >= time) this.curve = null;
  }

  setTargetAtTime(value: number, startTime = 0) {
    if (
      this.curve &&
      startTime >= this.curve.start &&
      startTime < this.curve.start + this.curve.duration
    ) {
      throw new DOMException(
        'The automation event overlaps an active setValueCurveAtTime curve.',
        'NotSupportedError',
      );
    }
    this.value = value;
    this.targets.push(value);
  }

  setValueCurveAtTime(_values: Float32Array, start: number, duration: number) {
    if (
      this.curve &&
      start < this.curve.start + this.curve.duration &&
      start + duration > this.curve.start
    ) {
      throw new DOMException(
        'The new curve overlaps an active setValueCurveAtTime curve.',
        'NotSupportedError',
      );
    }
    this.curve = { start, duration };
  }

  get curveLive() {
    return this.curve !== null;
  }
}

interface FakeGraphNode {
  connect: (target: FakeGraphNode) => void;
  disconnect: () => void;
}

const node = (): FakeGraphNode => ({
  connect: () => undefined,
  disconnect: () => undefined,
});

function fakeAudioContext() {
  const params: FakeParam[] = [];
  const context = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    destination: node(),
    createMediaElementSource: () => node(),
    createBiquadFilter: () => ({
      ...node(),
      type: 'lowpass',
      frequency: new FakeParam(),
      gain: (() => {
        const param = new FakeParam();
        params.push(param);
        return param;
      })(),
      Q: new FakeParam(),
    }),
    createGain: () => {
      const param = new FakeParam();
      params.push(param);
      return { ...node(), gain: param };
    },
    createDynamicsCompressor: () => ({
      ...node(),
      threshold: new FakeParam(),
      knee: new FakeParam(),
      ratio: new FakeParam(),
      attack: new FakeParam(),
      release: new FakeParam(),
    }),
    createStereoPanner: () => ({ ...node(), pan: new FakeParam() }),
    resume: vi.fn(async () => {
      context.state = 'running';
    }),
    close: vi.fn(async () => {
      context.state = 'closed' as AudioContextState;
    }),
  };
  return { context, params };
}

const sections: VolumeFixSection[] = [
  { start: 0, end: 2, gain: 2.5 },
  { start: 2, end: 30, gain: 1 },
];

let elements: HTMLAudioElement[];
let engine: MixAudio | undefined;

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

function trackElement(index: number, duration = 30) {
  Object.defineProperty(elements[index], 'duration', { value: duration });
  return elements[index];
}

async function loadAndStartWithFixVolume(context: { currentTime: number }, blob: Blob) {
  // The settings-effect ordering: corrections are stored before playback.
  engine!.setVolumeFix(blob, 2.5, sections);
  engine!.load(blob);
  trackElement(0);
  await engine!.play();
  // A second application of the toggle-on path, exactly as the settings
  // effect re-applies it once the fix arrives: the non-immediate envelope.
  context.currentTime = 3;
  engine!.setVolumeFix(blob, 2.5, sections);
}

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
  engine = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Fix volume toggle during playback', () => {
  it('turns off mid-playback with a live envelope without throwing', async () => {
    const { context } = fakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const events = callbacks();
    engine = new MixAudio(events);
    const blob = new Blob(['song']);
    await loadAndStartWithFixVolume(context, blob);

    // Time has passed; the envelope started at ~3.2 and is still live.
    context.currentTime = 6;
    expect(() => engine!.setVolumeFix(blob, 1, undefined)).not.toThrow();
    expect(events.error).not.toHaveBeenCalled();
  });

  it('turns off while paused and resumes playback afterwards', async () => {
    const { context } = fakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const events = callbacks();
    engine = new MixAudio(events);
    const blob = new Blob(['song']);
    await loadAndStartWithFixVolume(context, blob);

    context.currentTime = 4;
    engine.pause();
    expect(() => engine!.setVolumeFix(blob, 1, undefined)).not.toThrow();
    await expect(engine!.play()).resolves.toBeUndefined();
    expect(events.error).not.toHaveBeenCalled();
  });

  it('turns off after a seek with the envelope live', async () => {
    const { context } = fakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const events = callbacks();
    engine = new MixAudio(events);
    const blob = new Blob(['song']);
    await loadAndStartWithFixVolume(context, blob);

    context.currentTime = 9;
    engine.seek(2);
    expect(() => engine!.setVolumeFix(blob, 1, undefined)).not.toThrow();
    expect(events.error).not.toHaveBeenCalled();
  });

  it('turns off on a track change while the previous envelope is live', async () => {
    const { context } = fakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const events = callbacks();
    engine = new MixAudio(events);
    const first = new Blob(['first']);
    const second = new Blob(['second']);
    await loadAndStartWithFixVolume(context, first);

    context.currentTime = 6;
    engine.load(second);
    trackElement(0);
    // The settings effect re-applies the toggle to every local track,
    // including the one being faded out.
    expect(() => {
      engine!.setVolumeFix(first, 1, undefined);
      engine!.setVolumeFix(second, 1, undefined);
    }).not.toThrow();
    expect(events.error).not.toHaveBeenCalled();
  });

  it('turns off after the track ends', async () => {
    const { context } = fakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const events = callbacks();
    engine = new MixAudio(events);
    const blob = new Blob(['song']);
    await loadAndStartWithFixVolume(context, blob);

    context.currentTime = 30.5;
    // Simulate the browser firing `ended` at the end of the song.
    elements[0].dispatchEvent(new Event('ended'));
    expect(events.ended).toHaveBeenCalled();
    expect(() => engine!.setVolumeFix(blob, 1, undefined)).not.toThrow();
  });

  it('survives an audio-context interruption (suspend) and re-attaches on resume', async () => {
    const { context } = fakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const events = callbacks();
    engine = new MixAudio(events);
    const blob = new Blob(['song']);
    await loadAndStartWithFixVolume(context, blob);

    // Simulate the OS/browser interrupting audio routing (e.g. an audio
    // device change): the context drops to suspended and the engine's
    // periodic route()/resumeAudio path re-attaches the decks, re-applying
    // the envelope through the immediate path.
    context.state = 'suspended' as AudioContextState;
    context.currentTime = 8;
    await expect(engine!.resumeAudio()).resolves.toBeUndefined();
    expect(context.state).toBe('running');
    expect(() => engine!.setVolumeFix(blob, 1, undefined)).not.toThrow();
    expect(events.error).not.toHaveBeenCalled();
  });

  it('flaps the toggle rapidly without overlapping curves', async () => {
    const { context } = fakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const events = callbacks();
    engine = new MixAudio(events);
    const blob = new Blob(['song']);
    await loadAndStartWithFixVolume(context, blob);

    context.currentTime = 6;
    expect(() => {
      engine!.setVolumeFix(blob, 1, undefined);
      engine!.setVolumeFix(blob, 2.5, sections);
      engine!.setVolumeFix(blob, 1, undefined);
      engine!.setVolumeFix(blob, 2.5, sections);
    }).not.toThrow();
    expect(events.error).not.toHaveBeenCalled();
  });
});
