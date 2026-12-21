import { afterEach, expect, it, vi } from 'vitest';
import { searchWikipediaArtistImage } from './artistImages';

afterEach(() => vi.unstubAllGlobals());

it('returns the Wikimedia image the service vouched for', async () => {
  const url =
    'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/Shakira.jpg/640px-Shakira.jpg';
  const fetcher = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ results: [{ artist: 'Shakira', title: 'Shakira', imageUrl: url }] }),
  });
  vi.stubGlobal('fetch', fetcher);
  expect(await searchWikipediaArtistImage('Shakira')).toEqual([
    { artist: 'Shakira', title: 'Shakira', imageUrl: url, provider: 'Wikipedia' },
  ]);
  expect(String(fetcher.mock.calls[0][0])).toBe('/api/artist-image');
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({
    name: 'Shakira',
  });
});

it('never trusts an image host the service should not have returned', async () => {
  const fetcher = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      results: [{ artist: 'X', imageUrl: 'https://example.evil/x.jpg' }],
    }),
  });
  vi.stubGlobal('fetch', fetcher);
  expect(await searchWikipediaArtistImage('X')).toEqual([]);
});

it('degrades to an empty list on errors', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({}) }),
  );
  expect(await searchWikipediaArtistImage('Nobody')).toEqual([]);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  expect(await searchWikipediaArtistImage('Nobody')).toEqual([]);
});
