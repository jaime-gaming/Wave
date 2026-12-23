import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BASS_CUT_DB,
  BASS_SHELF_HZ,
  bassShelfDb,
  CLOSED_AIR_HZ,
  filterOutHz,
  MixGraph,
  OPEN_AIR_HZ,
} from './mixGraph';

class FakeParam {
  value = 0;
  targets: number[] = [];
  cancelScheduledValues() {}
  setTargetAtTime(value: number) {
    this.value = value;
    this.targets.push(value);
  }
}
interface FakeNode {
  connections: FakeNode[];
  connect: (node: FakeNode) => void;
  disconnect: () => void;
}
function fakeNode(): FakeNode {
  const node: FakeNode = {
    connections: [],
    connect(target) {
      node.connections.push(target);
    },
    disconnect() {
      node.connections = [];
    },
  };
  return node;
}
function fakeContext(initialState: 'running' | 'suspended' = 'running') {
  const filters: { type: string; frequency: FakeParam; gain: FakeParam }[] = [];
  const gains: { gain: FakeParam }[] = [];
  const context = {
    state: initialState as 'running' | 'suspended',
    currentTime: 10,
    destination: fakeNode(),
    createMediaElementSource: vi.fn(() => fakeNode()),
    createBiquadFilter: vi.fn(() => {
      const filter = Object.assign(fakeNode(), {
        type: 'lowpass',
        frequency: new FakeParam(),
        gain: new FakeParam(),
      });
      filters.push(filter);
      return filter;
    }),
    createGain: vi.fn(() => {
      const node = Object.assign(fakeNode(), { gain: new FakeParam() });
      gains.push(node);
      return node;
    }),
    resume: vi.fn(async () => {
      context.state = 'running';
    }),
    close: vi.fn(async () => undefined),
  };
  return { context, filters, gains };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mix graph', () => {
  it('builds a source → low shelf → gain chain per deck', () => {
    const { context, filters, gains } = fakeContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const graph = MixGraph.create();
    expect(graph).not.toBeNull();
    const element = document.createElement('audio');
    const chain = graph!.chain(element);
    expect(chain).not.toBeNull();
    expect(filters[0].type).toBe('lowshelf');
    expect(filters[0].frequency.value).toBe(BASS_SHELF_HZ);
    expect(gains[0].gain.value).toBe(1);

    const shelf = filters[0] as unknown as FakeNode;
    expect(shelf.connections[0]).toBe(gains[0] as unknown as FakeNode);

    graph!.setNormalization(element, 0.2, true);
    expect(gains[1].gain.value).toBe(0.2);
    expect(gains[0].gain.value).toBe(1);
    graph!.setNormalization(element, 4);
    expect(gains[1].gain.targets.at(-1)).toBe(4);
    graph!.setNormalization(element, 1, true);
    expect(gains[1].gain.value).toBe(1);
    graph!.setGain(element, 0.4);
    expect(gains[0].gain.value).toBe(0.4);
    graph!.setGain(element, 5);
    expect(gains[0].gain.value).toBe(1);
    graph!.setGain(element, Number.NaN);
    expect(gains[0].gain.value).toBe(0);
    graph!.setBass(element, -6, 0.5);

    expect(filters[0].gain.targets.length).toBeGreaterThan(0);
    expect(filters[0].gain.value).toBe(-6);
    graph!.setBass(element, -999);
    expect(filters[0].gain.value).toBe(BASS_CUT_DB);
    expect(graph!.available).toBe(true);
  });

  it('reuses one source per element instead of throwing', () => {
    const { context } = fakeContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const graph = MixGraph.create()!;
    const element = document.createElement('audio');
    graph.chain(element);
    graph.chain(element);
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
  });

  it('starts suspended and reports whether it can run', async () => {
    const { context } = fakeContext('suspended');
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const graph = MixGraph.create()!;
    expect(graph.running).toBe(false);
    expect(await graph.resume()).toBe(true);
    expect(graph.running).toBe(true);
  });

  it('reports that it cannot run when the browser refuses to resume', async () => {
    const { context } = fakeContext('suspended');
    context.resume = vi.fn(async () => undefined);
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const graph = MixGraph.create()!;
    expect(await graph.resume()).toBe(false);
    expect(graph.running).toBe(false);
  });

  it('degrades to nothing when Web Audio is missing', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(MixGraph.create()).toBeNull();
  });
});

describe('bass swap and stretch', () => {
  it('cuts the outgoing low end while opening the incoming one', () => {
    expect(bassShelfDb('outgoing', 0)).toBe(0);
    expect(bassShelfDb('incoming', 0)).toBe(BASS_CUT_DB);
    expect(bassShelfDb('outgoing', 1)).toBe(BASS_CUT_DB);
    expect(bassShelfDb('incoming', 1)).toBe(0);
    const middle = bassShelfDb('outgoing', 0.5);
    expect(middle).toBeLessThan(-5);
    expect(middle).toBeGreaterThan(BASS_CUT_DB);
    expect(bassShelfDb('outgoing', -1)).toBe(0);
  });
});

describe('the outgoing filter', () => {
  it('stays wide open for the first half and closes as the song leaves', () => {
    expect(filterOutHz(0)).toBe(OPEN_AIR_HZ);
    expect(filterOutHz(0.4)).toBe(OPEN_AIR_HZ);
    expect(filterOutHz(1)).toBe(CLOSED_AIR_HZ);

    let previous = OPEN_AIR_HZ;
    for (let step = 0; step <= 100; step++) {
      const value = filterOutHz(step / 100);
      expect(value).toBeLessThanOrEqual(previous);
      previous = value;
    }
  });

  it('clamps the corner so a deck can never be left sounding thin', () => {
    const { context, filters } = fakeContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const graph = MixGraph.create()!;
    const element = document.createElement('audio');
    graph.chain(element);
    const air = filters[1];
    expect(air.type).toBe('lowpass');
    expect(air.frequency.value).toBe(OPEN_AIR_HZ);
    graph.setAir(element, 40);
    expect(air.frequency.value).toBe(CLOSED_AIR_HZ);
    graph.setAir(element, Number.NaN);
    expect(air.frequency.value).toBe(OPEN_AIR_HZ);
  });
});

describe('mix graph per-section envelope', () => {
  const sections = [
    { start: 0, end: 2, gain: 3.2 },
    { start: 2, end: 4, gain: 1 },
    { start: 4, end: 6, gain: 2.1 },
  ];

  function envelopeFixture() {
    const { context, gains } = fakeContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    const graph = MixGraph.create();
    const element = document.createElement('audio');
    Object.defineProperty(element, 'duration', { value: 8, configurable: true });
    Object.defineProperty(element, 'currentTime', { value: 0, configurable: true, writable: true });
    graph!.chain(element);
    return { graph: graph!, element, gains, context };
  }

  it('schedules a gain curve instead of a constant when sections are present', () => {
    const { graph, element, gains } = envelopeFixture();
    const param = gains[1].gain as unknown as FakeParam & {
      curves: { values: Float32Array; start: number; duration: number }[];
      setValueCurveAtTime: (values: Float32Array, start: number, duration: number) => void;
    };
    param.curves = [];
    param.setValueCurveAtTime = function setValueCurveAtTime(
      this: typeof param,
      values: Float32Array,
      start: number,
      duration: number,
    ) {
      this.curves.push({ values, start, duration });
    };
    graph.setNormalization(element, 1, false, sections);
    expect(param.curves).toHaveLength(1);
    expect(param.curves[0].values.length).toBeGreaterThan(100);
    expect(param.curves[0].values[0]).toBeCloseTo(3.2, 4);
    expect(param.curves[0].duration).toBeCloseTo(8, 4);
    // past-the-end of sections the curve holds unity
    const tail = param.curves[0].values[param.curves[0].values.length - 1];
    expect(tail).toBe(1);
  });

  it('replacing a live envelope with a scalar gain does not overlap the curve', () => {
    const { graph, element, gains } = envelopeFixture();
    const param = gains[1].gain as unknown as {
      value: number;
      targets: number[];
      cancelScheduledValues: (time?: number) => void;
      setTargetAtTime: (value: number, when: number) => void;
      setValueCurveAtTime: (values: Float32Array, start: number, duration: number) => void;
      curve: { start: number; duration: number } | null;
    };
    param.curve = { start: 8, duration: 16 };
    param.setValueCurveAtTime = function setValueCurveAtTime(
      this: typeof param,
      _values,
      start,
      duration,
    ) {
      if (this.curve) throw new Error('NotSupportedError: overlapping setValueCurveAtTime');
      this.curve = { start, duration };
    };
    param.cancelScheduledValues = function cancelScheduledValues(this: typeof param, time = 0) {
      if (this.curve && this.curve.start >= time) this.curve = null;
    };
    param.setTargetAtTime = function setTargetAtTime(this: typeof param, value, when) {
      if (this.curve && when >= this.curve.start && when < this.curve.start + this.curve.duration)
        throw new Error('NotSupportedError: overlapping setTargetAtTime');
      this.value = value;
      this.targets.push(value);
    };
    expect(() => graph.setNormalization(element, 1, false)).not.toThrow();
    expect(param.curve).toBeNull();
    expect(param.targets.at(-1)).toBe(1);
  });

  it('drops back to a scalar gain when the sections go away', () => {
    const { graph, element, gains } = envelopeFixture();
    graph.setNormalization(element, 1, true, sections);
    graph.setNormalization(element, 2, true);
    expect(gains[1].gain.value).toBe(2);
  });
});
