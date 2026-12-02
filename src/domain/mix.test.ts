import { describe, it, expect } from 'vitest';
import { fullTailMixSeconds, mixCues, mixWindowReached, plannedMixWindow } from './mix';
it('conservatively bounds silence cues without trimming quiet music', () => {
  const values = new Float32Array(200);
  values.fill(0.1, 20, 180);
  expect(mixCues({ step: 0.1, values }, 20)).toEqual({ start: 1.85, end: 18.2 });
  expect(mixCues({ step: 0.1, values: new Float32Array(200).fill(0.004) }, 20)).toEqual({
    start: 0,
    end: 20,
  });
  const long = new Float32Array(1000);
  long.fill(0.1, 100, 900);
  expect(mixCues({ step: 0.1, values: long }, 100)).toEqual({ start: 4, end: 96 });
});
it('keeps short, silent, missing or unsupported recordings unchanged', () => {
  for (const envelope of [undefined, { step: 0.1, values: new Float32Array(100) }])
    expect(mixCues(envelope, 10)).toEqual({ start: 0, end: 10 });
  expect(mixCues({ step: 0.1, values: Float32Array.from([0, 0, 0.5]) }, 5)).toEqual({
    start: 0,
    end: 5,
  });
});
it('selects a bounded pair-specific window automatically', async () => {
  const { automaticMixSeconds } = await import('./mix');
  expect(automaticMixSeconds(240, 200)).toBeGreaterThan(automaticMixSeconds(20, 20));
  expect(automaticMixSeconds(4, 8)).toBeLessThanOrEqual(2);
  expect(automaticMixSeconds(1000, 1000)).toBe(30);

  expect(automaticMixSeconds(180, 200)).toBeGreaterThanOrEqual(16);
  expect(automaticMixSeconds(180, 200)).toBeLessThanOrEqual(30);
  expect(automaticMixSeconds(NaN, 20)).toBe(0);
});

describe('when a handover may start', () => {
  it('never begins before the final seconds of the file', () => {
    expect(mixWindowReached(120, 180, 8)).toBe(false);
    expect(mixWindowReached(160, 180, 8)).toBe(false);
    expect(mixWindowReached(170, 180, 8)).toBe(true);
  });

  it('keeps a short song whole too', () => {
    expect(mixWindowReached(3, 30, 4)).toBe(false);
    expect(mixWindowReached(20, 30, 4)).toBe(true);
  });

  it('refuses to judge a song with no known length', () => {
    expect(mixWindowReached(10, Number.NaN, 8)).toBe(false);
    expect(mixWindowReached(10, 0, 8)).toBe(false);
  });
});
it('does not trim from invalid or incomplete analysis envelopes', () => {
  for (const envelope of [
    { step: 0, values: Float32Array.from([0, 0.5]) },
    { step: NaN, values: Float32Array.from([0.5]) },
    { step: 0.1, values: Float32Array.from([0, 0.5, NaN]) },
    { step: 0.1, values: new Float32Array(10).fill(0.5) },
  ])
    expect(mixCues(envelope, 90)).toEqual({ start: 0, end: 90 });
});
it('never enters a short-song mix window at playback start or beyond valid clocks', () => {
  expect(mixWindowReached(0, 4, 24)).toBe(false);
  expect(mixWindowReached(2.5, 4, 24)).toBe(true);
  expect(mixWindowReached(-1, 30, 100)).toBe(false);
  expect(mixWindowReached(31, 30, 12)).toBe(false);
});

it('opens the scheduler early enough for a bar-aligned plan', () => {
  const window = plannedMixWindow(12, 240, 220);
  expect(window).toBe(20);
  expect(mixWindowReached(220, 240, window)).toBe(true);
  expect(mixWindowReached(220, 240, 12)).toBe(false);
  expect(plannedMixWindow(12, 240, undefined)).toBe(12);
  expect(plannedMixWindow(12, 240, Number.NaN)).toBe(12);
});

it('keeps the outgoing fade until its end and rejects a short incoming song', () => {
  expect(fullTailMixSeconds(218, 240, 12, 40)).toBe(22);
  expect(fullTailMixSeconds(218, 240, 12, 33)).toBeUndefined();
  expect(fullTailMixSeconds(239.8, 240, 0, 40)).toBeUndefined();
  expect(fullTailMixSeconds(218, Number.NaN, 0, 40)).toBeUndefined();
});

it('rejects transitions starting before either recording', () => {
  expect(fullTailMixSeconds(-1, 10, 0, 30)).toBeUndefined();
  expect(fullTailMixSeconds(1, 10, -1, 30)).toBeUndefined();
});
