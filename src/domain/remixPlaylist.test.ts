import { expect, it } from 'vitest';
import { remixPlaylistName } from './remixPlaylist';

it('keeps saved snapshots distinguishable, case-insensitively and within the name limit', () => {
  expect(remixPlaylistName('29 Oct 2026', [])).toBe('Remix · 29 Oct 2026');
  expect(remixPlaylistName('29 Oct 2026', ['remix · 29 oct 2026', 'Remix · 29 Oct 2026 (2)'])).toBe(
    'Remix · 29 Oct 2026 (3)',
  );
  const label = 'a'.repeat(200);
  const first = remixPlaylistName(label, []);
  const second = remixPlaylistName(label, [first]);
  expect(first).toHaveLength(100);
  expect(second).toHaveLength(100);
  expect(second.endsWith(' (2)')).toBe(true);
});
