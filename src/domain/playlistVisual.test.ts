import { describe, expect, it } from 'vitest';
import { playlistIcon, playlistIconTone } from './playlistVisual';

describe('Wave playlist sleeves', () => {
  it('normalizes custom and hashed hues', () => {
    expect(playlistIconTone('any', 372)).toEqual({ hue: 12, saturation: 46 });
    expect(playlistIconTone('any', -20)).toEqual({ hue: 340, saturation: 46 });
    expect(playlistIconTone('any').hue).toBeGreaterThanOrEqual(0);
    expect(playlistIconTone('any').hue).toBeLessThan(360);
  });
  it('draws a flat sleeve from a curated palette and the supplied hue family', () => {
    const icon = decodeURIComponent(playlistIcon('mix', 'Night drive', 'remix', 210));
    expect(icon).toContain('hsl(210');
    expect(icon).not.toContain('<linearGradient');
    expect(icon).not.toContain('<radialGradient');
    expect(icon).toContain('>REMIX</text>');
    expect(icon).toContain('>NI</text>');
    expect(icon).toContain('Nº ');
  });
  it('uses image-independent initials and a safe fallback', () => {
    expect(decodeURIComponent(playlistIcon('mix', '  42 Bloom  ', 'daily', 20))).toContain('>42<');
    expect(decodeURIComponent(playlistIcon('mix', '…', 'personal', 20))).toContain('>W<');
    expect(decodeURIComponent(playlistIcon('mix', 'Night', 'daily', 20))).toContain('>DAILY MIX</text>');
    expect(decodeURIComponent(playlistIcon('mix', 'Night', 'personal', 20))).toContain('>WAVE</text>');
  });
  it('keeps flat artwork escaping and deterministic output', () => {
    const a = playlistIcon('mix', 'A & B', 'personal', 20);
    expect(a).toBe(playlistIcon('mix', 'A & B', 'personal', 20));
    expect(decodeURIComponent(a)).toContain('A &amp; B');
  });
});
