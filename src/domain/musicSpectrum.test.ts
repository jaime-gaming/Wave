import { expect, it } from 'vitest';
import { spectrumBands } from './musicSpectrum';
it.each([
  [100, 'bass'],
  [1000, 'body'],
  [6000, 'air'],
] as const)('classifies %i Hz without claiming instrument identity', (hz, band) => {
  const bins = new Float32Array(1024).fill(-Infinity);
  bins[Math.round((hz * 2048) / 24000)] = -12;
  const result = spectrumBands(bins, 24000, 2048);
  expect(result[band]).toBeGreaterThan(0.7);
  for (const other of ['bass', 'body', 'air'] as const)
    if (other !== band) expect(result[other]).toBe(0);
});
it('ignores invalid values, subsonic and out-of-range bins', () => {
  const bins = new Float32Array(1024).fill(-Infinity);
  bins[0] = 0;
  bins[1] = NaN;
  bins[2] = 1;
  expect(spectrumBands(bins, 48000, 2048)).toEqual({ bass: 0, body: 0, air: 0, presence: 0 });
});

it('tracks the presence range without claiming it identifies a voice', () => {
  const bins = new Float32Array(1024).fill(-Infinity);
  bins[Math.round((1000 * 2048) / 24000)] = -12;
  expect(spectrumBands(bins, 24000, 2048).presence).toBeGreaterThan(0.7);
  bins.fill(-Infinity);
  bins[Math.round((100 * 2048) / 24000)] = -12;
  expect(spectrumBands(bins, 24000, 2048).presence).toBe(0);
});

it('preserves a gradual response rather than hard clipping moderate energy', () => {
  const bins = new Float32Array(1024).fill(-Infinity);
  const index = Math.round((1000 * 2048) / 24000);
  bins[index] = -24;
  const quiet = spectrumBands(bins, 24000, 2048).body;
  bins[index] = -12;
  const louder = spectrumBands(bins, 24000, 2048).body;
  expect(quiet).toBeGreaterThan(0);
  expect(louder).toBeGreaterThan(quiet);
  expect(louder).toBeLessThan(1);
});
