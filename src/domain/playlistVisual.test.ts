import { expect, it } from 'vitest';
import { playlistIcon } from './playlistVisual';

it('makes stable Wave sleeves for each playlist', () => {
  expect(playlistIcon('one', 'Morning')).toBe(playlistIcon('one', 'Morning'));
  expect(playlistIcon('one', 'Morning')).not.toBe(playlistIcon('two', 'Morning'));
  const svg = decodeURIComponent(playlistIcon('one', 'Morning'));
  expect(svg).toContain('MO');
  expect(svg).toContain('WAVE');
  expect(svg).toContain('<path');
});
it('escapes names rather than injecting markup', () => {
  const svg = decodeURIComponent(playlistIcon('mix', '<&'));
  expect(svg).toContain('&lt;&amp;');
  expect(svg).not.toContain('<text><');
  expect(svg).not.toContain('<image');
});
