import { spectrumBands, type MusicBands } from './musicSpectrum';

/** Use Wave's frequency bands with a small noise floor and its gradual attack/release. */
export function smoothClipLights(
  previous: readonly number[],
  bands: MusicBands,
  seconds: number,
): [number, number, number] {
  return (['bass', 'body', 'air'] as const).map((band, index) => {
    const measured = Math.max(0, (bands[band] - 0.08) / 0.92);
    const target = Math.pow(measured, 0.65);
    const old = previous[index] ?? 0;
    const rate = target > old ? (index === 0 ? 9 : 6) : 2.2;
    return old + (target - old) * (1 - Math.exp(-rate * seconds));
  }) as [number, number, number];
}

/** Blackman-windowed spectrum, matching the analyser used by the live player. */
export function clipSpectrum(buffer: AudioBuffer, at: number): MusicBands {
  const n = 2048;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  const center = Math.floor(at * buffer.sampleRate);
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) =>
    buffer.getChannelData(i),
  );
  for (let i = 0; i < n; i++) {
    const index = center + i - n / 2;
    let sample = 0;
    if (index >= 0 && index < buffer.length)
      for (const data of channels) sample += data[index] / channels.length;
    const phase = (2 * Math.PI * i) / n;
    real[i] = sample * (0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase));
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [real[i], real[j]] = [real[j], real[i]];
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = (-2 * Math.PI) / size;
    const stepR = Math.cos(angle),
      stepI = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let wr = 1,
        wi = 0;
      for (let j = 0; j < size / 2; j++) {
        const a = start + j,
          b = a + size / 2;
        const tr = wr * real[b] - wi * imag[b],
          ti = wr * imag[b] + wi * real[b];
        real[b] = real[a] - tr;
        imag[b] = imag[a] - ti;
        real[a] += tr;
        imag[a] += ti;
        const next = wr * stepR - wi * stepI;
        wi = wr * stepI + wi * stepR;
        wr = next;
      }
    }
  }
  const bins = new Float32Array(n / 2);
  for (let i = 0; i < bins.length; i++) {
    const magnitude = Math.hypot(real[i], imag[i]) / n;
    bins[i] = magnitude > 0 ? 20 * Math.log10(magnitude) : -Infinity;
  }
  return spectrumBands(bins, buffer.sampleRate, n);
}

/** Same order and timings as Wave's opening wordmark. */
export function outroStrokeProgress(index: number, elapsed: number): number {
  const delay = index === 0 ? 0 : index < 3 ? 0.08 : index === 3 ? 0.15 : 0.21;
  const p = Math.max(0, Math.min(1, (elapsed - delay) / 0.68));
  return 1 - (1 - p) ** 3;
}
