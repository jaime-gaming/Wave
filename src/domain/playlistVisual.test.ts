import { describe, expect, it } from 'vitest';
import { fitSleeveTitle, playlistIcon, playlistIconTone } from './playlistVisual';

describe('Wave playlist sleeves', () => {
  it('normalizes custom and hashed hues', () => {
    expect(playlistIconTone('any', 372)).toEqual({ hue: 12, saturation: 46 });
    expect(playlistIconTone('any', -20)).toEqual({ hue: 340, saturation: 46 });
    expect(playlistIconTone('any').hue).toBeGreaterThanOrEqual(0);
    expect(playlistIconTone('any').hue).toBeLessThan(360);
  });
  it('draws the generated sleeve from the supplied hue family with the fitted title', () => {
    const icon = decodeURIComponent(playlistIcon('mix', 'Night drive', 'remix', 210));
    expect(icon).toContain('hsl(196 46% 22%');
    expect(icon).toContain('hsl(218 82% 78%');
    expect(icon).toContain('hsl(210 26% 93%');
    expect(icon).toContain('>Night drive</text>');
  });
  it('fits long titles by wrapping or shrinking, and keeps the no-text fallback', () => {
    expect(fitSleeveTitle('  Spacious   Grooves  ')?.lines).toEqual(['Spacious', 'Grooves']);
    const longName = Array.from({ length: 30 }, (_, i) => `track${i}`).join(' ');
    expect(
      fitSleeveTitle('Supercalifragilisticexpialidocious mixtape vol ii')?.lines.length,
    ).toBeLessThanOrEqual(3);
    expect(fitSleeveTitle(longName)?.fontSize).toBe(12);
    expect(decodeURIComponent(playlistIcon('mix', '…', 'personal', 20))).toContain('>W<');
    const fitted = decodeURIComponent(
      playlistIcon(
        'mix',
        'A very very very long playlist title that must shrink onto the sleeve',
        'personal',
        20,
      ),
    );
    // 70 chars fit the three lines at a smaller size — fitted, not clipped.
    expect(fitted).toContain('font-size="14"');
    expect(fitted).not.toContain('…');
    const enormous = decodeURIComponent(playlistIcon('mix', longName, 'personal', 20));
    expect(enormous).toContain('…');
  });
  it('escapes the fitted title inside the sleeve', () => {
    const icon = decodeURIComponent(playlistIcon('mix', 'Tom & Jerry <3', 'personal', 20));
    expect(icon).toContain('Tom &amp; Jerry &lt;3');
    expect(icon).not.toContain('<3</text>');
  });
  it('never draws Wave marks or mix badges on the sleeve', () => {
    expect(decodeURIComponent(playlistIcon('mix', 'Night drive', 'personal', 210))).not.toContain(
      '>WAVE</text>',
    );
    expect(decodeURIComponent(playlistIcon('mix', 'Night drive', 'daily', 210))).not.toContain(
      'DAILY MIX',
    );
    expect(decodeURIComponent(playlistIcon('mix', 'Night drive', 'remix', 210))).not.toContain(
      'REMIX</text>',
    );
  });
});
