import { afterEach, expect, it, vi } from 'vitest';
import { availableArtwork, onlineFeaturesEnabled, onlineFetch, setOnlineFeatures } from './network';

afterEach(() => {
  setOnlineFeatures(true);
  localStorage.removeItem('wave-automatic-online');
  vi.unstubAllGlobals();
});

it('stops an active request, refuses new ones and allows them again', async () => {
  const pending = vi.fn(
    (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      }),
  );
  vi.stubGlobal('fetch', pending);
  const request = onlineFetch('https://example.test/data');
  expect(pending).toHaveBeenCalledOnce();
  setOnlineFeatures(false);
  await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  await expect(onlineFetch('/api/youtube-search')).rejects.toMatchObject({ name: 'AbortError' });
  expect(pending).toHaveBeenCalledOnce();
  setOnlineFeatures(true);
  expect(onlineFeaturesEnabled()).toBe(true);
});

it('keeps local artwork while stopping remote artwork when disabled', () => {
  expect(availableArtwork('https://example.test/a.jpg', false)).toBeUndefined();
  expect(availableArtwork('blob:local', false)).toBe('blob:local');
  expect(availableArtwork('data:image/png;base64,a', false)).toBe('data:image/png;base64,a');
});
