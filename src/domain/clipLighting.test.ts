import { describe, expect, it } from 'vitest';
import { clipSpectrum, smoothClipLights, outroStrokeProgress } from './clipLighting';

function sound(amplitude: number, frequency: number): AudioBuffer {
  const sampleRate = 24000;
  const samples = new Float32Array(sampleRate);
  for (let i = 0; i < samples.length; i++)
    samples[i] = amplitude * Math.sin((2 * Math.PI * frequency * i) / sampleRate);
  return {
    sampleRate,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples,
  } as unknown as AudioBuffer;
}

describe('clip lighting', () => {
  it('ignores quiet noise and responds gradually to different parts of music', () => {
    const quiet = clipSpectrum(sound(0.001, 1000), 0.5);
    expect(smoothClipLights([0, 0, 0], quiet, 1 / 15)).toEqual([0, 0, 0]);
    const bass = clipSpectrum(sound(0.8, 100), 0.5);
    const body = clipSpectrum(sound(0.8, 1000), 0.5);
    expect(bass.bass).toBeGreaterThan(bass.body);
    expect(body.body).toBeGreaterThan(body.bass);
    const first = smoothClipLights([0, 0, 0], body, 1 / 15);
    const second = smoothClipLights(first, body, 1 / 15);
    expect(first[1]).toBeGreaterThan(0);
    expect(first[1]).toBeLessThan(second[1]);
    expect(second[1]).toBeLessThan(1);
  });
  it('draws the word in the same order as the opening logo', () => {
    expect(outroStrokeProgress(0, 0)).toBe(0);
    expect(outroStrokeProgress(0, 0.1)).toBeGreaterThan(outroStrokeProgress(3, 0.1));
    expect(outroStrokeProgress(4, 0.1)).toBe(0);
    expect(outroStrokeProgress(5, 1)).toBe(1);
  });
});
