export interface MusicBands {
  bass: number;
  body: number;
  air: number;
  // Energy in the speech/presence range, not a voice or instrument classifier.
  presence: number;
}
export function spectrumBands(
  decibels: Float32Array,
  sampleRate: number,
  fftSize: number,
): MusicBands {
  const sums = { bass: 0, body: 0, air: 0, presence: 0 };
  for (let i = 1; i < decibels.length; i++) {
    const hz = (i * sampleRate) / fftSize,
      db = decibels[i];
    if (!Number.isFinite(db) || db > 0 || hz < 35 || hz > 12000) continue;
    const band = hz < 250 ? 'bass' : hz < 2500 ? 'body' : 'air';
    const power = 10 ** (db / 10);
    sums[band] += power;
    if (hz >= 300 && hz < 3400) sums.presence += power;
  }
  // Soft compression retains changes in louder recordings instead of clipping
  // every band to the same maximum.
  const level = (power: number) => Math.tanh(Math.sqrt(power) * 4.5);
  return {
    bass: level(sums.bass),
    body: level(sums.body),
    air: level(sums.air),
    presence: level(sums.presence),
  };
}
