import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useArtistPhotos } from './useArtistPhotos';
import { makeTrack } from '../test/fixtures';
import { searchDeezer } from '../services/musicBrainz';
import { downloadArtistPhoto } from '../services/artistPhoto';
import { readArtwork } from '../data/artwork';
import { searchWikipediaArtistImage } from '../services/artistImages';

vi.mock('../services/artistImages', () => ({ searchWikipediaArtistImage: vi.fn() }));
vi.mock('../services/musicBrainz', () => ({ searchDeezer: vi.fn() }));
vi.mock('../services/artistPhoto', () => ({ downloadArtistPhoto: vi.fn() }));
vi.mock('../data/artwork', () => ({ readArtwork: vi.fn() }));
afterEach(() => {
  vi.resetAllMocks();
  vi.mocked(searchWikipediaArtistImage).mockResolvedValue([]);
});

it('only saves a matching artist without an existing photo', async () => {
  vi.mocked(searchDeezer).mockResolvedValue([
    {
      title: 'Other',
      artist: 'Someone else',
      album: '',
      provider: 'Deezer',
      artistArtworkUrl: 'https://example.test/wrong.jpg',
    },
    {
      title: 'Song',
      artist: 'New Artist',
      album: '',
      provider: 'Deezer',
      artistArtworkUrl: 'https://example.test/right.jpg',
    },
  ]);
  vi.mocked(downloadArtistPhoto).mockResolvedValue(new File(['image'], 'cover.jpg'));
  vi.mocked(readArtwork).mockResolvedValue('data:image/jpeg;base64,aW1hZ2U=');
  const save = vi.fn().mockResolvedValue(true);
  const tracks = [makeTrack({ artist: 'Existing' }), makeTrack({ artist: 'New Artist' })];
  const { result } = renderHook(() =>
    useArtistPhotos(tracks, [{ name: 'Existing', artwork: 'already' }], save),
  );
  await act(async () => result.current.find());
  expect(searchDeezer).toHaveBeenCalledTimes(1);
  expect(downloadArtistPhoto).toHaveBeenCalledWith(
    'https://example.test/right.jpg',
    expect.any(AbortSignal),
  );
  expect(save).toHaveBeenCalledWith('New Artist', 'data:image/jpeg;base64,aW1hZ2U=');
  expect(result.current.progress).toEqual({ done: 1, total: 1, found: 1 });
});

it('falls back to Wikipedia when Deezer has no matching photo', async () => {
  vi.mocked(searchDeezer).mockResolvedValue([]);
  vi.mocked(searchWikipediaArtistImage).mockResolvedValue([
    {
      artist: 'New Artist',
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/x.jpg',
      provider: 'Wikipedia',
    },
  ]);
  vi.mocked(downloadArtistPhoto).mockResolvedValue(new File(['image'], 'cover.jpg'));
  vi.mocked(readArtwork).mockResolvedValue('data:image/jpeg;base64,aW1hZ2U=');
  const save = vi.fn().mockResolvedValue(true);
  const { result } = renderHook(() =>
    useArtistPhotos([makeTrack({ artist: 'New Artist' })], [], save),
  );
  await act(async () => result.current.find());
  expect(downloadArtistPhoto).toHaveBeenCalledWith(
    'https://upload.wikimedia.org/wikipedia/commons/x.jpg',
    expect.any(AbortSignal),
  );
  expect(save).toHaveBeenCalledWith('New Artist', 'data:image/jpeg;base64,aW1hZ2U=');
});

it('does not ask Wikipedia when Deezer already had a matching photo', async () => {
  vi.mocked(searchDeezer).mockResolvedValue([
    {
      title: 'Song',
      artist: 'New Artist',
      album: '',
      provider: 'Deezer',
      artistArtworkUrl: 'https://example.test/right.jpg',
    },
  ]);
  vi.mocked(downloadArtistPhoto).mockResolvedValue(new File(['image'], 'cover.jpg'));
  vi.mocked(readArtwork).mockResolvedValue('data:image/jpeg;base64,aW1hZ2U=');
  const save = vi.fn().mockResolvedValue(true);
  const { result } = renderHook(() =>
    useArtistPhotos([makeTrack({ artist: 'New Artist' })], [], save),
  );
  await act(async () => result.current.find());
  expect(searchWikipediaArtistImage).not.toHaveBeenCalled();
});

it('does not save a late result after the search is cancelled on unmount', async () => {
  let resolve!: (value: Awaited<ReturnType<typeof searchDeezer>>) => void;
  vi.mocked(searchDeezer).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const save = vi.fn();
  const { result, unmount } = renderHook(() =>
    useArtistPhotos([makeTrack({ artist: 'Artist' })], [], save),
  );
  let search!: Promise<void>;
  act(() => {
    search = result.current.find();
  });
  await waitFor(() => expect(searchDeezer).toHaveBeenCalled());
  unmount();
  await act(async () => {
    resolve([
      {
        title: 'Song',
        artist: 'Artist',
        album: '',
        provider: 'Deezer',
        artistArtworkUrl: 'https://example.test/photo.jpg',
      },
    ]);
    await search;
  });
  expect(downloadArtistPhoto).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

it('searches individual collaboration credits and falls back to the artist index', async () => {
  vi.mocked(searchDeezer).mockImplementation(async (name, _signal, _unavailable, artistsOnly) =>
    artistsOnly && name === 'Guest'
      ? [
          {
            title: 'Artist',
            artist: 'Guest',
            album: '',
            artistArtworkUrl: 'https://example.test/guest.jpg',
          },
        ]
      : [],
  );
  vi.mocked(downloadArtistPhoto).mockResolvedValue(new File(['image'], 'cover.jpg'));
  vi.mocked(readArtwork).mockResolvedValue('data:image/jpeg;base64,aW1hZ2U=');
  const save = vi.fn().mockResolvedValue(true);
  const { result } = renderHook(() =>
    useArtistPhotos(
      [makeTrack({ artist: 'Main feat. Guest' })],
      [{ name: 'MAIN', artwork: 'existing' }],
      save,
    ),
  );
  await act(async () => result.current.find());
  expect(searchDeezer).toHaveBeenCalledWith('Guest', expect.any(AbortSignal), undefined, true);
  expect(save).toHaveBeenCalledWith('Guest', 'data:image/jpeg;base64,aW1hZ2U=');
  expect(result.current.progress).toEqual({ done: 1, total: 1, found: 1 });
});
