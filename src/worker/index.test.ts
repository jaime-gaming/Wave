import { afterEach, expect, it, vi } from 'vitest';
import worker, { extractYouTubeSearchResults, publicPlaylistText } from './index';
import { parsePlaylistText } from '../domain/importFile';
const env = { ASSETS: { fetch: vi.fn(async () => new Response('asset')) } };
const request = (url: string, origin = 'https://wave.test') =>
  new Request('https://wave.test/api/import-playlist', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  });
afterEach(() => vi.unstubAllGlobals());
it('extracts bounded public Spotify metadata for local matching', () => {
  const html =
    '<script id="__NEXT_DATA__" type="application/json">' +
    JSON.stringify({ props: { trackList: [{ title: 'Song, part 1', subtitle: 'Artist' }] } }) +
    '</script>';
  const list = parsePlaylistText(publicPlaylistText(html));
  expect(list.entries[0]).toMatchObject({ title: 'Song, part 1', artist: 'Artist' });
});
it('reads YouTube page JSON without executing scripts', () => {
  const html =
    '<script>var ytInitialData = ' +
    JSON.stringify({
      contents: [
        {
          playlistVideoRenderer: {
            title: { runs: [{ text: 'Song' }] },
            shortBylineText: { runs: [{ text: 'Artist' }] },
          },
        },
      ],
    }) +
    ';</script>';
  expect(parsePlaylistText(publicPlaylistText(html)).entries[0]).toMatchObject({
    title: 'Song',
    artist: 'Artist',
  });
});
it('rejects foreign origins and arbitrary hosts without a request', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect((await worker.fetch(request('https://127.0.0.1/private'), env)).status).toBe(400);
  expect(
    (
      await worker.fetch(
        request('https://youtube.com/playlist?list=PL123456789', 'https://evil.test'),
        env,
      )
    ).status,
  ).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
});
it('uses a canonical HTTPS provider URL, forbids redirects and never stores metadata', async () => {
  const html =
    '<script id="__NEXT_DATA__">{"trackList":[{"title":"Song","subtitle":"Artist"}]}</script>';
  const fetch = vi.fn().mockResolvedValue(new Response(html));
  vi.stubGlobal('fetch', fetch);
  const response = await worker.fetch(
    request('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?tracking=private'),
    env,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(fetch).toHaveBeenCalledWith(
    'https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M',
    expect.objectContaining({ redirect: 'error' }),
  );
});
it('keeps the application assets and unknown API routes separate', async () => {
  expect(await (await worker.fetch(new Request('https://wave.test/Remix'), env)).text()).toBe(
    'asset',
  );
  expect((await worker.fetch(new Request('https://wave.test/api/unknown'), env)).status).toBe(404);
});
it('serves CORS-free YouTube video metadata from /api/youtube-meta', async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/oembed')) {
      return new Response(
        JSON.stringify({ title: 'Daft Punk - Digital Love', author_name: 'Daft Punk - Topic' }),
        { status: 200 },
      );
    }
    return new Response(
      '<script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"dQw4w9WgXcQ","title":"Daft Punk - Digital Love","author":"Daft Punk - Topic","lengthSeconds":"301"}};</script>',
      { status: 200 },
    );
  });
  vi.stubGlobal('fetch', fetch);
  const res = await worker.fetch(
    new Request('https://wave.test/api/youtube-meta?id=dQw4w9WgXcQ', {
      headers: { origin: 'https://wave.test' },
    }),
    env,
  );
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    videoId: 'dQw4w9WgXcQ',
    title: 'Daft Punk - Digital Love',
    author: 'Daft Punk - Topic',
    duration: 301,
  });
});
it('extracts public YouTube playlist entries from /api/youtube-playlist', async () => {
  const html =
    '<script>var ytInitialData = ' +
    JSON.stringify({
      metadata: { playlistMetadataRenderer: { title: 'Late Night Synth' } },
      contents: [
        {
          playlistVideoRenderer: {
            videoId: 'dQw4w9WgXcQ',
            title: { runs: [{ text: 'M83 - Midnight City' }] },
            shortBylineText: { runs: [{ text: 'M83' }] },
            lengthSeconds: '244',
          },
        },
      ],
    }) +
    ';</script>';
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(html, { status: 200 })));
  const res = await worker.fetch(
    new Request('https://wave.test/api/youtube-playlist', {
      method: 'POST',
      headers: { origin: 'https://wave.test', 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.youtube.com/playlist?list=PL1234567890' }),
    }),
    env,
  );
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    playlistId: 'PL1234567890',
    title: 'Late Night Synth',
    videos: [
      expect.objectContaining({
        videoId: 'dQw4w9WgXcQ',
        title: 'M83 - Midnight City',
        duration: 244,
      }),
    ],
  });
});

it('extracts YouTube catalog search results cleanly and validates /api/youtube-search', async () => {
  const items = extractYouTubeSearchResults({
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'dQw4w9WgXcQ',
                        title: { runs: [{ text: 'M83 - Midnight City (Official Video)' }] },
                        ownerText: { runs: [{ text: 'M83' }] },
                        lengthText: { simpleText: '4:04' },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  });
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    videoId: 'dQw4w9WgXcQ',
    title: 'M83 - Midnight City (Official Video)',
    author: 'M83',
    duration: 244,
  });

  const crossOrigin = await worker.fetch(
    new Request('https://wave.test/api/youtube-search', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      body: JSON.stringify({ q: 'Midnight City' }),
    }),
    env,
  );
  expect(crossOrigin.status).toBe(403);
});

it('finds a Windows download in an older stable release, ignoring unsafe and prerelease assets', async () => {
  const fetch = vi.fn(
    async () =>
      new Response(
        JSON.stringify([
          {
            prerelease: true,
            assets: [
              {
                name: 'Wave.exe',
                browser_download_url:
                  'https://github.com/jaime-gaming/Wave/releases/download/preview/Wave.exe',
              },
            ],
          },
          {
            assets: [
              {
                name: 'Wave.exe',
                browser_download_url:
                  'https://evil.test/jaime-gaming/Wave/releases/download/v0.2.2/Wave.exe',
              },
            ],
          },
          {
            assets: [
              {
                name: 'Wave-Windows-x64-unsigned.zip',
                browser_download_url:
                  'https://github.com/jaime-gaming/Wave/releases/download/v0.2.1/Wave-Windows-x64-unsigned.zip',
              },
            ],
          },
        ]),
      ),
  );
  vi.stubGlobal('fetch', fetch);
  const response = await worker.fetch(new Request('https://wave.test/api/download/windows'), env);
  expect(response.status).toBe(302);
  expect(response.headers.get('location')).toBe(
    'https://github.com/jaime-gaming/Wave/releases/download/v0.2.1/Wave-Windows-x64-unsigned.zip',
  );
  expect(
    (await worker.fetch(new Request('https://wave.test/api/download/other'), env)).status,
  ).toBe(404);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('never offers an incompatible test-only Android build as an update', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify([
            {
              assets: [
                {
                  name: 'Wave-Android-test-only.apk',
                  browser_download_url:
                    'https://github.com/jaime-gaming/Wave/releases/download/v0.3.0/Wave-Android-test-only.apk',
                },
              ],
            },
            {
              assets: [
                {
                  name: 'Wave.apk',
                  browser_download_url:
                    'https://github.com/jaime-gaming/Wave/releases/download/v0.2.2/Wave.apk',
                },
              ],
            },
          ]),
        ),
    ),
  );
  const response = await worker.fetch(new Request('https://wave.test/api/download/android'), env);
  expect(response.headers.get('location')).toBe(
    'https://github.com/jaime-gaming/Wave/releases/download/v0.2.2/Wave.apk',
  );
});

it('fails loudly instead of redirecting to a stale build when the lookup fails or is unsafe', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify([
            {
              assets: [{ name: 'Wave.apk', browser_download_url: 'https://example.com/Wave.apk' }],
            },
          ]),
        ),
    ),
  );
  const response = await worker.fetch(new Request('https://wave.test/api/download/android'), env);
  expect(response.status).toBe(503);
  expect(response.headers.get('location')).toBeNull();
  expect(await response.json()).toMatchObject({
    error: expect.stringContaining('github.com/jaime-gaming/Wave/releases'),
  });
});

it('answers 503 through the whole failure path when the GitHub API is unavailable', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('network down');
    }),
  );
  const response = await worker.fetch(new Request('https://wave.test/api/download/windows'), env);
  expect(response.status).toBe(503);
  expect(response.headers.get('location')).toBeNull();
});
it('ranks provider results before concurrently fetching matching lyrics', async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('music.163.com/weapi/search/get')) {
      expect(init?.method).toBe('POST');
      expect(String(init?.body)).toContain('params=');
      expect(String(init?.body)).toContain('encSecKey=');
      return new Response(
        JSON.stringify({
          result: {
            songs: [
              ...Array.from({ length: 3 }, (_, i) => ({
                id: i + 1,
                name: 'Unrelated title',
                ar: [{ name: 'Artist' }],
                dt: 200000,
              })),
              { id: 99, name: 'Song', ar: [{ name: 'Artist' }], dt: 200000 },
            ],
          },
        }),
      );
    }
    if (url.includes('music.163.com/api/song/lyric'))
      return new Response(JSON.stringify({ yrc: { lyric: '[0,1000](0,500,0)Hello' } }));
    return new Response(JSON.stringify({ candidates: [] }));
  });
  vi.stubGlobal('fetch', fetch);
  const response = await worker.fetch(
    new Request('https://wave.test/api/word-lyrics', {
      method: 'POST',
      headers: { origin: 'https://wave.test', 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Song', artist: 'Artist', duration: 200 }),
    }),
    env,
  );
  expect(await response.json()).toMatchObject({
    results: [{ provider: 'netease', id: '99', artist: 'Artist', duration: 200 }],
  });
  expect(fetch.mock.calls.some(([url]) => String(url).includes('id=1&'))).toBe(false);
});

it('searches Deezer only for an explicit same-origin request, returning metadata only', async () => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        data: [
          {
            title: 'Song',
            duration: 200,
            artist: { name: 'Artist' },
            album: { title: 'Album' },
            preview: 'https://secret.test/audio',
          },
        ],
      }),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  const req = (origin: string) =>
    new Request('https://wave.test/api/deezer-search', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'Artist Song' }),
    });
  expect((await worker.fetch(req('https://other.test'), env)).status).toBe(403);
  const response = await worker.fetch(req('https://wave.test'), env);
  expect(await response.json()).toEqual({
    results: [
      { title: 'Song', artist: 'Artist', album: 'Album', duration: 200, provider: 'Deezer' },
    ],
  });
  expect(String(fetcher.mock.calls[0][0])).toContain('https://api.deezer.com/search?');
});

it('reads public Deezer playlist pages using only the canonical API and reports partial results', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              title: 'Song, one',
              artist: { name: 'Artist' },
              album: { title: 'Album' },
              duration: 220,
            },
          ],
          next: 'https://untrusted.example/',
        }),
      ),
    )
    .mockResolvedValueOnce(new Response('', { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  const response = await worker.fetch(
    request('https://www.deezer.com/es/playlist/123456?track=private'),
    env,
  );
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data.partial).toBe(true);
  expect(parsePlaylistText(data.text).entries[0]).toMatchObject({
    title: 'Song, one',
    artist: 'Artist',
    duration: 220,
  });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://api.deezer.com/playlist/123456/tracks?limit=100&index=0',
    'https://api.deezer.com/playlist/123456/tracks?limit=100&index=100',
  ]);
});

it('searches the Deezer artist index with an image-host allowlist', async () => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        data: [
          {
            name: 'Artist',
            picture_medium: 'https://cdns-images.dzcdn.net/images/artist/photo.jpg',
          },
          { name: 'Other', picture_medium: 'https://evil.example/photo.jpg' },
        ],
      }),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  const req = new Request('https://wave.test/api/deezer-search', {
    method: 'POST',
    headers: { origin: 'https://wave.test', 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'Artist', artistsOnly: true }),
  });
  const response = await worker.fetch(req, env);
  expect(String(fetcher.mock.calls[0][0])).toContain('https://api.deezer.com/search/artist?');
  expect(await response.json()).toEqual({
    results: [
      {
        title: 'Artist',
        artist: 'Artist',
        album: '',
        artistArtworkUrl: 'https://cdns-images.dzcdn.net/images/artist/photo.jpg',
        provider: 'Deezer',
      },
      { title: 'Artist', artist: 'Other', album: '', provider: 'Deezer' },
    ],
  });
});

it('proxies only bounded Deezer artist images without redirects', async () => {
  const photoRequest = (url: string, origin = 'https://wave.test') =>
    new Request('https://wave.test/api/artist-photo', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    });
  const fetch = vi.fn().mockResolvedValue(
    new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
      headers: { 'content-type': 'image/jpeg' },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  expect((await worker.fetch(photoRequest('https://127.0.0.1/images/artist/a'), env)).status).toBe(
    400,
  );
  expect(
    (await worker.fetch(photoRequest('https://cdns-images.dzcdn.net/images/cover/a'), env)).status,
  ).toBe(400);
  expect(
    (
      await worker.fetch(
        photoRequest('https://cdns-images.dzcdn.net/images/artist/a', 'https://evil.test'),
        env,
      )
    ).status,
  ).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  const response = await worker.fetch(
    photoRequest('https://cdns-images.dzcdn.net/images/artist/a'),
    env,
  );
  expect(response.status).toBe(200);
  expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff]);
  expect(fetch).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ redirect: 'error' }),
  );
  fetch.mockResolvedValueOnce(new Response('bad', { headers: { 'content-type': 'text/html' } }));
  expect(
    (await worker.fetch(photoRequest('https://cdns-images.dzcdn.net/images/artist/a'), env)).status,
  ).toBe(502);
  fetch.mockResolvedValueOnce(
    new Response(new Uint8Array(5 * 1024 * 1024 + 1), {
      headers: { 'content-type': 'image/jpeg' },
    }),
  );
  expect(
    (await worker.fetch(photoRequest('https://cdns-images.dzcdn.net/images/artist/a'), env)).status,
  ).toBe(502);
});

it('serves a Wikipedia artist image when one exists and stays strict otherwise', async () => {
  const imageRequest = (name: string, origin = 'https://wave.test') =>
    new Request('https://wave.test/api/artist-image', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ name, lang: 'en' }),
    });
  const summary = {
    type: 'standard',
    title: 'Shakira',
    description: 'Colombian singer-songwriter',
    thumbnail: {
      source:
        'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/Shakira.jpg/640px-Shakira.jpg',
    },
  };
  const fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(summary), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  expect((await worker.fetch(imageRequest('Shakira', 'https://evil.test'), env)).status).toBe(403);
  const ok = await worker.fetch(imageRequest('Shakira'), env);
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({
    results: [
      {
        artist: 'Shakira',
        title: 'Shakira',
        imageUrl:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/Shakira.jpg/640px-Shakira.jpg',
        provider: 'Wikipedia',
      },
    ],
  });
  expect(String(fetch.mock.calls[0][0])).toContain(
    'en.wikipedia.org/api/rest_v1/page/summary/Shakira',
  );
  expect(fetch.mock.calls[0][1]).toMatchObject({ redirect: 'error' });

  // Disambiguation-style pages and non-Wikimedia thumbnails are refused.
  fetch.mockResolvedValue(
    new Response(JSON.stringify({ ...summary, type: 'disambiguation' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
  const dab = await worker.fetch(imageRequest('Shakira'), env);
  expect(await dab.json()).toEqual({ results: [] });
  fetch.mockResolvedValue(
    new Response(
      JSON.stringify({ ...summary, thumbnail: { source: 'https://example.test/x.jpg' } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ),
  );
  const foreign = await worker.fetch(imageRequest('Shakira'), env);
  expect(await foreign.json()).toEqual({ results: [] });
});

it('proxies bounded Wikimedia artist images without redirects', async () => {
  const photoRequest = (url: string, origin = 'https://wave.test') =>
    new Request('https://wave.test/api/artist-photo', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    });
  const fetch = vi.fn().mockResolvedValue(
    new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
      headers: { 'content-type': 'image/png' },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  expect(
    (
      await worker.fetch(
        photoRequest('https://upload.wikimedia.org/wikipedia/commons/1/1a/x.png'),
        env,
      )
    ).status,
  ).toBe(200);
  expect(
    (await worker.fetch(photoRequest('https://upload.wikimedia.org/en.wikipedia.org/x.png'), env))
      .status,
  ).toBe(400);
  expect(
    (
      await worker.fetch(
        photoRequest('https://upload.wikimedia.org.evil.test/wikipedia/commons/1/1a/x.png'),
        env,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await worker.fetch(
        photoRequest(
          'https://upload.wikimedia.org/wikipedia/commons/1/1a/x.png',
          'https://evil.test',
        ),
        env,
      )
    ).status,
  ).toBe(403);
});

it('hardens the static assets with security headers', async () => {
  const response = await worker.fetch(new Request('https://wave.test/Remix'), env);
  const csp = response.headers.get('content-security-policy') ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain('frame-ancestors');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  expect(response.headers.get('permissions-policy')).toContain('camera=(self)');
  // The asset binding's own cache headers must survive.
  const custom = {
    ASSETS: {
      fetch: vi.fn(
        async () => new Response('asset', { headers: { 'cache-control': 'public, max-age=3600' } }),
      ),
    },
  };
  const cached = await worker.fetch(new Request('https://wave.test/app.js'), custom);
  expect(cached.headers.get('cache-control')).toBe('public, max-age=3600');
  expect(cached.headers.get('x-content-type-options')).toBe('nosniff');
});
