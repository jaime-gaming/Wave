import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLibrary } from './useLibrary';
import {
  getTracks,
  saveTrack,
  deleteTrack,
  toggleTrackFavorite,
  editTrackMetadata,
  restoreTrackMetadata,
  recordContentHash,
} from '../data/library';
import { readTrack } from '../data/import';
import { fetchVideoMeta, fetchYouTubePlaylist } from '../services/videoMeta';
import { makeTrack } from '../test/fixtures';

vi.mock('../data/library', () => ({
  getTracks: vi.fn(),
  saveTrack: vi.fn(),
  deleteTrack: vi.fn(),
  toggleTrackFavorite: vi.fn(),
  getPlaylists: vi.fn().mockResolvedValue([]),
  editTrackMetadata: vi.fn(),
  restoreTrackMetadata: vi.fn(),
  recordContentHash: vi.fn(),
  saveLyricsResult: vi.fn(),
  saveTrackLyrics: vi.fn(),
}));
vi.mock('../services/videoMeta', () => ({
  fetchVideoMeta: vi.fn(),
  fetchYouTubePlaylist: vi.fn(),
}));
vi.mock('../data/import', async (original) => ({
  ...(await original<typeof import('../data/import')>()),
  readTrack: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(getTracks).mockResolvedValue([]);
  vi.mocked(saveTrack).mockResolvedValue(undefined);
  vi.mocked(deleteTrack).mockResolvedValue(undefined);
  vi.mocked(toggleTrackFavorite).mockImplementation(async (id) =>
    makeTrack({ id, favorite: true }),
  );
  vi.mocked(readTrack).mockImplementation(async (file, id) => makeTrack({ id, blob: file }));
  vi.mocked(fetchVideoMeta).mockReset().mockResolvedValue({
    title: 'Midnight City',
    artist: 'M83',
    rawTitle: 'M83 - Midnight City (Official Video)',
    author: 'M83',
    duration: 244,
  });
  vi.mocked(fetchYouTubePlaylist).mockReset().mockResolvedValue(null);
});
describe('library workflow', () => {
  it('imports a file once and reports duplicate and unsupported files', async () => {
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    const file = new File(['music'], 'Signal.wav', { lastModified: 1 });
    await act(async () => {
      await result.current.importFiles([file, file, new File(['x'], 'notes.txt')]);
    });
    expect(result.current.tracks).toHaveLength(1);
    expect(saveTrack).toHaveBeenCalledTimes(1);
    expect(result.current.message).toContain('1 already');
    expect(result.current.message).toContain(
      '1 skipped (MP3, WAV, M4A, OGG, FLAC, Opus or WebM, up to 200 MB)',
    );
    expect(result.current.progress).toBeNull();
  });
  it('reports failed files, keeps the songs that imported and counts storage', async () => {
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(readTrack).mockRejectedValueOnce(new Error('cannot parse'));
    await act(async () => {
      await result.current.importFiles([
        new File(['a'], 'broken.wav'),
        new File(['b'], 'Signal.wav'),
        new File(['c'], 'notes.txt'),
      ]);
    });
    const report = result.current.importReport;
    expect(report).toMatchObject({ cancelled: false, total: 3, processed: 3, retryable: 1 });
    expect(report?.added).toEqual([
      { id: expect.any(String), title: 'Signal', artist: 'Wave Tests' },
    ]);
    expect(report?.failed).toEqual([
      { name: 'broken.wav', reason: 'unreadable' },
      { name: 'notes.txt', reason: 'format' },
    ]);
    expect(report?.addedBytes).toBeGreaterThan(0);
    expect(result.current.message).toContain('1 track added');
    expect(result.current.message).toContain('1 skipped');
  });

  it('stops starting new files when the import is cancelled and keeps what is saved', async () => {
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(readTrack).mockImplementation(async (file, id) => {
      if (file.name === 'b.wav') result.current.cancelImport();
      return makeTrack({ id, blob: file, fileName: file.name });
    });
    await act(async () => {
      await result.current.importFiles([
        new File(['a'], 'a.wav'),
        new File(['b'], 'b.wav'),
        new File(['c'], 'c.wav'),
      ]);
    });
    const report = result.current.importReport;
    expect(report).toMatchObject({ cancelled: true, total: 3, processed: 2 });
    expect(report?.added).toHaveLength(2);
    expect(saveTrack).toHaveBeenCalledTimes(2);
    expect(result.current.message).toContain('Stopped by you');
  });

  it('retries only the failed files without duplicating the songs already saved', async () => {
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(readTrack).mockRejectedValueOnce(new Error('cannot parse'));
    await act(async () => {
      await result.current.importFiles([new File(['a'], 'broken.wav')]);
    });
    expect(result.current.importReport?.retryable).toBe(1);
    await act(async () => {
      result.current.retryFailedImport();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.tracks).toHaveLength(1));
    expect(saveTrack).toHaveBeenCalledTimes(1);
    expect(result.current.importReport?.added.map((song) => song.title)).toEqual(['Signal']);
  });

  it('adds a YouTube song as a reference, without downloading anything', async () => {
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    let added: Awaited<ReturnType<typeof result.current.addYouTube>> | undefined;
    await act(async () => {
      added = await result.current.addYouTube('https://youtu.be/dQw4w9WgXcQ');
    });
    expect(added?.ok).toBe(true);
    expect(result.current.tracks[0]).toMatchObject({
      source: 'youtube',
      videoId: 'dQw4w9WgXcQ',
      title: 'Midnight City',
      artist: 'M83',
      size: 0,
    });
    expect(result.current.tracks[0].blob).toBeUndefined();

    expect(saveTrack).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'youtube', videoId: 'dQw4w9WgXcQ' }),
    );

    await act(async () => {
      added = await result.current.addYouTube('https://youtu.be/dQw4w9WgXcQ');
    });
    expect(added).toEqual(expect.objectContaining({ ok: false }));
    await act(async () => {
      added = await result.current.addYouTube('https://www.youtube.com/playlist?list=PLabcdefgh');
    });
    expect(added).toEqual(expect.objectContaining({ ok: false }));
    expect(result.current.tracks).toHaveLength(1);

    vi.mocked(fetchYouTubePlaylist).mockResolvedValueOnce({
      playlistId: 'PLabcdefgh12',
      title: 'Synthwave Night',
      videos: [
        {
          videoId: 'dQw4w9WgXcQ',
          title: 'Midnight City',
          artist: 'M83',
          duration: 244,
          thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
        },
        {
          videoId: '9bZkp7q19f0',
          title: 'Nightcall',
          artist: 'Kavinsky',
          duration: 258,
          thumbnail: 'https://i.ytimg.com/vi/9bZkp7q19f0/mqdefault.jpg',
        },
      ],
    });
    await act(async () => {
      added = await result.current.addYouTube('https://www.youtube.com/playlist?list=PLabcdefgh12');
    });
    expect(added).toMatchObject({ ok: true, added: 1 });
    expect(result.current.tracks).toHaveLength(2);
    expect(result.current.tracks[1]).toMatchObject({
      source: 'youtube',
      videoId: '9bZkp7q19f0',
      title: 'Nightcall',
      artist: 'Kavinsky',
    });
  });
  it('keeps successful imports when a later write fails', async () => {
    vi.mocked(saveTrack).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('quota'));
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.importFiles([new File(['x'], 'a.wav'), new File(['y'], 'b.wav')]);
    });
    expect(result.current.tracks).toHaveLength(1);
    expect(result.current.error).toContain('storage');
    expect(result.current.progress).toBeNull();
  });
  it('imports the rest of a folder when one file cannot be read', async () => {
    vi.mocked(readTrack).mockRejectedValueOnce(new Error('bad tag'));
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.importFiles([
        new File(['x'], 'broken.mp3'),
        new File(['y'], 'fine.wav'),
      ]);
    });
    expect(result.current.tracks).toHaveLength(1);
    expect(result.current.message).toContain('could not be imported');
    expect(result.current.error).toBe('');
  });
  it('reports a quota failure as full storage and stops the import', async () => {
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(saveTrack).mockRejectedValue(
      new DOMException('The quota has been exceeded.', 'QuotaExceededError'),
    );
    await act(async () => {
      await result.current.importFiles([new File(['a'], 'a.wav'), new File(['b'], 'b.wav')]);
    });
    const report = result.current.importReport;
    expect(report?.outOfSpace).toBe(true);
    expect(saveTrack).toHaveBeenCalledTimes(1);
    expect(result.current.error).toContain('storage is unavailable or full');
    expect(result.current.tracks).toHaveLength(0);
  });
  it('keeps importing other files and offers retry when a save fails without a storage error', async () => {
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(saveTrack).mockRejectedValueOnce(new Error('indexedDB blew up'));
    await act(async () => {
      await result.current.importFiles([new File(['a'], 'one.wav'), new File(['b'], 'two.wav')]);
    });
    const report = result.current.importReport;
    expect(report?.outOfSpace).toBe(false);
    expect(report?.added.map((track) => track.title)).toEqual(['Signal']);
    expect(report?.failed).toEqual([{ name: 'one.wav', reason: 'save-failed' }]);
    expect(report?.retryable).toBe(1);
    expect(result.current.error).toBe('');
  });
  it('reports initialization errors instead of hanging', async () => {
    vi.mocked(getTracks).mockRejectedValueOnce(new Error('blocked'));
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toContain('could not be opened');
  });
  it('does not change favorites or remove a track after a failed write', async () => {
    const track = makeTrack();
    vi.mocked(getTracks).mockResolvedValue([track]);
    vi.mocked(saveTrack).mockRejectedValue(new Error('quota'));
    vi.mocked(toggleTrackFavorite).mockRejectedValue(new Error('quota'));
    vi.mocked(deleteTrack).mockRejectedValue(new Error('blocked'));
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.toggleFavorite(track);
    });
    expect(result.current.tracks[0].favorite).toBe(false);
    await act(async () => {
      expect(await result.current.remove(track.id)).toBe(false);
    });
    expect(result.current.tracks).toHaveLength(1);
  });
  it('preserves the active Blob across favorite, edit, and restore updates', async () => {
    const track = makeTrack();
    const freshBlob = new Blob(['another structured clone']);
    vi.mocked(getTracks).mockResolvedValue([track]);
    vi.mocked(toggleTrackFavorite).mockResolvedValue({ ...track, favorite: true, blob: freshBlob });
    vi.mocked(editTrackMetadata).mockResolvedValue({
      ...track,
      title: 'Custom title',
      favorite: true,
      blob: freshBlob,
    });
    vi.mocked(restoreTrackMetadata).mockResolvedValue({
      ...track,
      favorite: true,
      blob: freshBlob,
    });
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.toggleFavorite(track);
    });
    expect(result.current.tracks[0].blob).toBe(track.blob);
    await act(async () => {
      expect(
        await result.current.editMetadata(track.id, {
          title: 'Custom title',
          artist: track.artist,
          album: track.album,
        }),
      ).toBe(true);
    });
    expect(result.current.tracks[0].title).toBe('Custom title');
    expect(result.current.tracks[0].favorite).toBe(true);
    expect(result.current.tracks[0].blob).toBe(track.blob);
    await act(async () => {
      expect(await result.current.restoreMetadata(track.id)).toBe(true);
    });
    expect(result.current.tracks[0].title).toBe(track.title);
    expect(result.current.tracks[0].blob).toBe(track.blob);
  });
  it('retains saved metadata when editing or restoration fails', async () => {
    const track = makeTrack();
    vi.mocked(getTracks).mockResolvedValue([track]);
    vi.mocked(editTrackMetadata).mockRejectedValue(new Error('quota'));
    vi.mocked(restoreTrackMetadata).mockRejectedValue(new Error('blocked'));
    const { result } = renderHook(useLibrary);
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      expect(
        await result.current.editMetadata(track.id, { title: 'Custom', artist: '', album: '' }),
      ).toBe(false);
    });
    expect(result.current.tracks[0]).toBe(track);
    await act(async () => {
      expect(await result.current.restoreMetadata(track.id)).toBe(false);
    });
    expect(result.current.tracks[0]).toBe(track);
  });
});

it('deduplicates legacy bytes without changing IDs and permits removal/reimport', async () => {
  const old = makeTrack({ id: 'legacy', blob: new File(['music'], 'old.wav'), size: 5 });
  vi.mocked(getTracks).mockResolvedValue([old]);
  vi.mocked(recordContentHash).mockResolvedValue(old);
  const { result } = renderHook(useLibrary);
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(() => result.current.importFiles([new File(['music'], 'renamed.wav')]));
  expect(result.current.tracks.map((track) => track.id)).toEqual(['legacy']);
  expect(recordContentHash).toHaveBeenCalledWith('legacy', expect.any(String));
  expect(saveTrack).not.toHaveBeenCalled();
  await act(() => result.current.remove('legacy'));
  await act(() => result.current.importFiles([new File(['music'], 'again.wav')]));
  expect(result.current.tracks).toHaveLength(1);
  expect(result.current.tracks[0].id).not.toBe('legacy');
  expect(saveTrack).toHaveBeenCalledOnce();
});

it('indexes legacy tracks once per size while importing a batch', async () => {
  const old = makeTrack({ id: 'legacy-index', blob: new File(['music'], 'old.wav'), size: 5 });
  vi.mocked(getTracks).mockResolvedValue([old]);
  vi.mocked(recordContentHash).mockResolvedValue(old);
  const { result } = renderHook(useLibrary);
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(() =>
    result.current.importFiles([
      new File(['music'], 'copy.wav'),
      new File(['other'], 'another.wav'),
      new File(['other'], 'duplicate.wav'),
    ]),
  );
  expect(recordContentHash).toHaveBeenCalledTimes(1);
  expect(result.current.tracks).toHaveLength(2);
  expect(result.current.message).toContain('2 already');
  expect(old.contentHash).toBeUndefined();
});

it('reuses an existing YouTube song during playlist migration', async () => {
  const existing = makeTrack({ id: 'yt-dQw4w9WgXcQ', source: 'youtube', videoId: 'dQw4w9WgXcQ' });
  vi.mocked(getTracks).mockResolvedValueOnce([existing]);
  const { result } = renderHook(useLibrary);
  await waitFor(() => expect(result.current.loading).toBe(false));
  let track: typeof existing | null = null;
  await act(async () => {
    track = await result.current.addPlaylistVideo({
      videoId: 'dQw4w9WgXcQ',
      title: 'Says',
      artist: 'Nils Frahm',
      duration: 214,
      thumbnail: '',
    });
  });
  expect(track).toMatchObject({ id: existing.id });
  expect(saveTrack).not.toHaveBeenCalled();
  expect(result.current.tracks).toHaveLength(1);
});

it('warns when a YouTube playlist only partly saves because storage fails', async () => {
  vi.mocked(fetchYouTubePlaylist).mockResolvedValueOnce({
    playlistId: 'PLabcdefgh12',
    title: 'Mix',
    videos: [
      { videoId: 'dQw4w9WgXcQ', title: 'One', artist: 'A', duration: 1, thumbnail: '' },
      { videoId: '9bZkp7q19f0', title: 'Two', artist: 'B', duration: 1, thumbnail: '' },
    ],
  });
  vi.mocked(saveTrack).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('quota'));
  const { result } = renderHook(useLibrary);
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => {
    await result.current.addYouTube('https://www.youtube.com/playlist?list=PLabcdefgh12');
  });
  expect(result.current.tracks).toHaveLength(1);
  expect(result.current.error).toMatch(/storage.*full/i);
});
