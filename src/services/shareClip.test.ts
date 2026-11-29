import { describe, expect, it } from 'vitest';
import { energeticStart, renderShareClip } from './shareClip';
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
