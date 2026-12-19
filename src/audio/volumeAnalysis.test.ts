import { describe, it, expect } from 'vitest';
import {
  BALANCED_MAX_LUFS,
  BALANCED_MIN_LUFS,
  MAX_BOOST_LINEAR,
  VOLUME_FIX_VERSION,
  volumeCorrection,
} from './volumeAnalysis';

const tone = (level: number, frames = 44100) =>
  Float32Array.from({ length: frames }, (_, i) => level * Math.sin(i * 0.1));

describe('Fix volume', () => {
  it('raises a quiet recording cleanly while preserving headroom', () => {
    const fix = volumeCorrection([tone(0.05)], 22050);
    expect(fix.algorithmVersion).toBe(VOLUME_FIX_VERSION);
    expect(fix.applied).toBe(true);
    expect(fix.action).toBe('boost');
    expect(fix.gain).toBeGreaterThan(1.5);
    expect(fix.gain).toBeLessThanOrEqual(MAX_BOOST_LINEAR);
    expect(0.05 * fix.gain).toBeLessThan(0.95);
    expect(fix.lufs).toBeLessThan(BALANCED_MIN_LUFS);
  });

  it('leaves already well-leveled modern recordings completely untouched', () => {
    const fix = volumeCorrection([tone(0.42)], 22050);
    expect(fix.lufs).toBeGreaterThanOrEqual(BALANCED_MIN_LUFS);
    expect(fix.lufs).toBeLessThanOrEqual(BALANCED_MAX_LUFS);
    expect(fix.applied).toBe(false);
    expect(fix.action).toBe('balanced');
    expect(fix.gain).toBe(1);
  });

  it('can lift a quiet track that contains a lone transient click using limiter-assisted headroom', () => {
    const audio = tone(0.05);
    audio[50] = 0.98;
    const fix = volumeCorrection([audio], 22050);
    expect(fix.applied).toBe(true);
    expect(fix.action).toBe('boost');
    expect(fix.gain).toBeGreaterThan(1);
    expect(fix.limiterAssisted).toBe(true);

    expect(0.05 * fix.gain).toBeLessThan(0.85);
  });

  it('does not count dead air as a quiet recording', () => {
    const audio = tone(0.08);
    const padded = new Float32Array(audio.length * 3);
    padded.set(audio, audio.length);
    expect(volumeCorrection([padded], 22050).gain).toBeCloseTo(
      volumeCorrection([audio], 22050).gain,
      1,
    );
  });

  it('only gently trims extremely hot recordings without crushing them', () => {
    const fix = volumeCorrection([tone(0.92)], 22050);
    expect(fix.applied).toBe(true);
    expect(fix.action).toBe('trim');
    expect(fix.gain).toBeLessThan(1);
    expect(fix.gain).toBeGreaterThanOrEqual(0.55);
  });

  it('measures all channels safely', () => {
    const fix = volumeCorrection([tone(0.05), tone(0.95)], 22050);
    expect(fix.gain).toBeLessThanOrEqual(1);
  });

  it('checks between samples when estimating peak headroom', () => {
    const audio = tone(0.04);
    audio.set([-0.8, 0.9, 0.7, -0.9], 100);
    const fix = volumeCorrection([audio], 22050);
    expect(fix.peakDb).toBeGreaterThan(20 * Math.log10(0.9));
  });

  it('refuses silence, invalid samples and invalid sample rates', () => {
    expect(() => volumeCorrection([new Float32Array(100)], 22050)).toThrow();
    expect(() => volumeCorrection([new Float32Array([NaN])], 22050)).toThrow();
    expect(() => volumeCorrection([tone(0.1)], 0)).toThrow();
  });
});

describe('Fix volume — per-section lift', () => {
  const sectionSignal = () => {
    // 2 s loud body + 2 s quiet body, joined: a song with a quiet part.
    const loud = tone(0.42, 44100);
    const quiet = tone(0.02, 44100);
    const audio = new Float32Array(loud.length + quiet.length);
    audio.set(loud, 0);
    audio.set(quiet, loud.length);
    return audio;
  };

  it('lifts a quiet part of an otherwise fine song without touching the loud part', () => {
    const fix = volumeCorrection([sectionSignal()], 44100);
    expect(fix.sections).toBeDefined();
    const sections = fix.sections!;
    expect(sections.length).toBeGreaterThan(0);
    // sections tile the song without gaps or overlaps
    for (let i = 1; i < sections.length; i++) {
      expect(sections[i].start).toBeCloseTo(sections[i - 1].end, 2);
    }
    const boosted = sections.filter((section) => section.gain > 1.2);
    expect(boosted.length).toBeGreaterThan(0);
    // the opening loud stretch stays untouched
    expect(sections[0].start).toBeGreaterThanOrEqual(0.6);
    // the deep lift lives in the quiet half
    const lifted = sections.filter((section) => section.gain > 2);
    expect(lifted.length).toBeGreaterThan(0);
    for (const section of lifted) expect(section.start).toBeGreaterThanOrEqual(0.9);
  });

  it('leaves dead air alone', () => {
    const quiet = tone(0.02, 44100);
    const padded = new Float32Array(quiet.length * 3);
    padded.set(quiet, quiet.length); // silence, music, silence
    const fix = volumeCorrection([padded], 44100);
    // the two fully silent seconds before the music are never raised; the
    // lift may begin one analysis window early, like a fade-in, but not sooner
    const boosted = fix.sections?.filter((section) => section.gain !== 1) ?? [];
    expect(boosted.length).toBeGreaterThan(0);
    expect(boosted[0].start).toBeGreaterThanOrEqual(0.6);
    expect(boosted[boosted.length - 1].end).toBeLessThanOrEqual(3);
  });

  it('produces no sections for a uniform recording', () => {
    const fix = volumeCorrection([tone(0.42)], 22050);
    expect(fix.sections ?? []).toHaveLength(0);
  });

  it('boosts the quiet intro of a hot song instead of leaving it behind', () => {
    // quiet intro, loud chorus
    const intro = tone(0.03, 22050);
    const chorus = tone(0.9, 22050 * 2);
    const audio = new Float32Array(intro.length + chorus.length);
    audio.set(intro, 0);
    audio.set(chorus, intro.length);
    const fix = volumeCorrection([audio], 22050);
    expect(fix.sections).toBeDefined();
    // the song starts with a lifted quiet intro
    expect(fix.sections![0].gain).toBeGreaterThan(1.2);
    const peak = Math.max(...fix.sections!.map((section) => section.gain));
    expect(peak).toBeGreaterThanOrEqual(fix.sections![0].gain);
  });
});
