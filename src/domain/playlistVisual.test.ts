import { describe, expect, it } from 'vitest';
import { playlistIcon, playlistIconTone } from './playlistVisual';

describe('Wave playlist sleeves', () => {
  it('normalizes custom and hashed hues', () => {
    expect(playlistIconTone('any', 372)).toEqual({ hue: 12, saturation: 46 });
    expect(playlistIconTone('any', -20)).toEqual({ hue: 340, saturation: 46 });
    expect(playlistIconTone('any').hue).toBeGreaterThanOrEqual(0);
    expect(playlistIconTone('any').hue).toBeLessThan(360);
  });
  it('draws the generated sleeve from the supplied hue family', () => {
    const icon = decodeURIComponent(playlistIcon('mix', 'Night drive', 'remix', 210));
    expect(icon).toContain('hsl(196 46% 22%');
    expect(icon).toContain('hsl(218 82% 78%');
    expect(icon).toContain('hsl(210 26% 93%');
    expect(icon).toContain('>NI</text>');
    expect(icon).toContain('>REMIX</text>');
  });
  it('uses image-independent initials and a safe fallback', () => {
    expect(decodeURIComponent(playlistIcon('mix', '  42 Bloom  ', 'daily', 20))).toContain('>42<');
    expect(decodeURIComponent(playlistIcon('mix', '…', 'personal', 20))).toContain('>W<');
  });
  it('keeps Wave off personal sleeves but keeps the mix badges', () => {
    expect(decodeURIComponent(playlistIcon('mix', 'Night drive', 'personal', 210))).not.toContain(
      '>WAVE</text>',
    );
    expect(decodeURIComponent(playlistIcon('mix', 'Night drive', 'daily', 210))).toContain(
      '>DAILY MIX</text>',
    );
    expect(decodeURIComponent(playlistIcon('mix', 'Night drive', 'remix', 210))).toContain(
      '>REMIX</text>',
    );
  });
});
