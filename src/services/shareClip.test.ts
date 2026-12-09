import { describe, expect, it } from 'vitest';
import { clipLightLevels, clipStart, energeticStart, renderShareClip } from './shareClip';
import { makeTrack } from '../test/fixtures';

function sound(seconds: number, channels = 1) {
  const sampleRate = 1000;
  const data = Array.from({ length: channels }, () => new Float32Array(seconds * sampleRate));
  return {
    data,
    buffer: {
      sampleRate,
      length: seconds * sampleRate,
      duration: seconds,
      numberOfChannels: channels,
      getChannelData: (channel: number) => data[channel],
    } as AudioBuffer,
  };
}
describe('share clip selection', () => {
  it('chooses the loudest complete window and considers both channels', () => {
    const { data, buffer } = sound(60, 2);
    data[1].fill(0.8, 30_000, 50_000);
    expect(energeticStart(buffer, 20)).toBe(30);
  });
  it('does not mistake a periodic signal for silence by sampling the same phase', () => {
    const { data, buffer } = sound(60);
    for (let i = 30_000; i < 50_000; i++) data[0][i] = i % 128 === 0 ? 0 : 0.5;
    expect(energeticStart(buffer, 20)).toBe(30);
  });
  it('keeps silence at the start and clamps short recordings', () => {
    expect(energeticStart(sound(20).buffer, 20)).toBe(0);
    expect(energeticStart(sound(15).buffer, 15)).toBe(0);
  });
  it('rejects missing local audio without trying to record a YouTube iframe', async () => {
    await expect(
      renderShareClip(
        makeTrack({ blob: undefined, source: 'youtube' }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('unsupported-track');
  });
});

it('responds separately to different parts of the sound and handles silence', () => {
  const bins = new Uint8Array(1024);
  expect(clipLightLevels(bins, 48000)).toEqual([0, 0, 0]);
  bins.fill(255, 2, 10);
  const bass = clipLightLevels(bins, 48000);
  expect(bass[0]).toBeGreaterThan(bass[1]);
  bins.fill(0);
  bins.fill(255, 100, 200);
  const high = clipLightLevels(bins, 48000);
  expect(high[2]).toBeGreaterThan(high[0]);
  expect(clipLightLevels(new Uint8Array(), 0)).toEqual([0, 0, 0]);
});

it('reserves the final five seconds for the animated ending', async () => {
  const { clipOutroProgress, SHARE_CLIP_SECONDS, SHARE_CLIP_MIN_SECONDS } =
    await import('./shareClip');
  expect(SHARE_CLIP_SECONDS).toBe(25);
  expect(SHARE_CLIP_MIN_SECONDS).toBe(25);
  expect(clipOutroProgress(19, 25)).toBe(0);
  expect(clipOutroProgress(22.5, 25)).toBeCloseTo(0.5);
  expect(clipOutroProgress(25, 25)).toBe(1);
});

it('fades smoothly to silence at the end without cutting the earlier music', async () => {
  const { clipFadeGain } = await import('./shareClip');
  expect(clipFadeGain(20)).toBe(1);
  expect(clipFadeGain(22)).toBe(1);
  expect(clipFadeGain(23.5)).toBeCloseTo(0.5);
  expect(clipFadeGain(25)).toBe(0);
  expect(clipFadeGain(26)).toBe(0);
});

it('honours a chosen moment and keeps it inside the decoded song', () => {
  const { buffer } = sound(60);
  expect(clipStart(buffer, 25, 12)).toBe(12);
  expect(clipStart(buffer, 25, -2)).toBe(0);
  expect(clipStart(buffer, 25, 100)).toBe(35);
  expect(clipStart(buffer, 25, NaN)).toBe(0);
});

it('leaves conservative space around the clip content for playback controls', async () => {
  const { SHARE_CLIP_SAFE: safe } = await import('./shareClip');
  expect(safe.left).toBeGreaterThanOrEqual(100);
  expect(720 - safe.right).toBeGreaterThanOrEqual(100);
  expect(safe.top).toBeGreaterThanOrEqual(180);
  expect(1280 - safe.bottom).toBeGreaterThanOrEqual(200);
});
