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

it('gives personal, Daily Mix and Remix their own stable artwork', () => {
  const personal = playlistIcon('one', 'Morning', 'personal');
  const daily = playlistIcon('one', 'Morning', 'daily');
  const remix = playlistIcon('one', 'Morning', 'remix');
  expect(new Set([personal, daily, remix]).size).toBe(3);
  expect(decodeURIComponent(daily)).toContain('DAILY MIX');
  expect(decodeURIComponent(remix)).toContain('REMIX');
});
