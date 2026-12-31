import { expect, it } from 'vitest';
import { blendHue } from './palette';
it('follows the short hue arc, including the zero crossing', () => {
  expect(blendHue(350, 10, 0.5)).toBe(0);
  expect(blendHue(10, 350, 0.5)).toBe(0);
  expect(blendHue(10, 220, 0.5)).toBe(295);
  expect(blendHue(10, 220, 2)).toBe(220);
  expect(blendHue(10, 220, -1)).toBe(10);
});

it('selects a dominant color rather than cancelling complementary colors', async () => {
  const { artworkColor } = await import('./palette');
  const pixels = Uint8ClampedArray.from([
    255, 20, 20, 255, 255, 20, 20, 255, 10, 220, 220, 255, 0, 0, 0, 0,
  ]);
  const result = artworkColor(pixels);
  expect(result.hue < 15 || result.hue > 345).toBe(true);
  expect(result.saturation).toBeGreaterThan(24);
});
it('ignores transparent pixels and handles neutral covers safely', async () => {
  const { artworkColor } = await import('./palette');
  expect(artworkColor(Uint8ClampedArray.from([255, 0, 0, 0, 150, 150, 150, 255]))).toEqual({
    hue: 226,
    saturation: 8,
  });
});
