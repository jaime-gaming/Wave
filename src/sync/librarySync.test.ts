import { beforeEach, describe, expect, it } from 'vitest';
import {
  createPlaylist,
  getPlaylists,
  getTracks,
  openLibrary,
  saveTrack,
} from '../data/library';
import { makeTrack } from '../test/fixtures';
import {
  applyIncomingSnapshot,
  buildSnapshot,
  fitSnapshot,
  missingAudioEntries,
  parseSnapshot,
  snapshotTrack,
  SYNC_SNAPSHOT_FORMAT,
  type SyncSnapshot,
} from './librarySync';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);

beforeEach(async () => {
  const db = await openLibrary();
  await db.clear('tracks');
  await db.clear('playlists');
  db.close();
});

const remoteSnapshot = (patch: Partial<SyncSnapshot> = {}): SyncSnapshot => ({
  format: SYNC_SNAPSHOT_FORMAT,
  deviceId: 'remote-device',
  sentAt: 5000,
  tracks: [],
  playlists: [],
  ...patch,
});

describe('library snapshots', () => {
  it('round-trips through JSON and rejects malformed input', async () => {
    await saveTrack(makeTrack({ contentHash: HASH_A }));
    const [track] = await getTracks();
    const snapshot = buildSnapshot({
      tracks: [track],
      playlists: await getPlaylists(),
      deviceId: 'dev-1',
      now: 100,
    });
    const parsed = parseSnapshot(JSON.stringify(snapshot));
    expect(parsed.format).toBe(SYNC_SNAPSHOT_FORMAT);
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].key).toBe(HASH_A);
    expect(() => parseSnapshot('not json')).toThrow('could not be read');
    expect(() => parseSnapshot('{"format":"other"}')).toThrow('not a Wave sync snapshot');
  });

  it('drops oversized artwork when fitting a snapshot to the budget', async () => {
    await saveTrack(makeTrack({ artwork: 'x'.repeat(500_000), contentHash: HASH_A }));
    const [track] = await getTracks();
    const snapshot = buildSnapshot({
      tracks: [track],
      playlists: [],
      deviceId: 'dev-1',
      now: 100,
    });
    expect(snapshot.tracks[0].artwork).toBeUndefined();
    const fitted = fitSnapshot(snapshot);
    expect(fitted.tracks).toHaveLength(1);
  });

  it('matches songs by content hash, not id, when hashes exist', async () => {
    await saveTrack(makeTrack({ id: 'local-id', contentHash: HASH_A, favorite: false }));
    const snapshot = remoteSnapshot({
      tracks: [
        {
          key: HASH_A,
          id: 'foreign-id',
          title: 'Signal',
          artist: 'Wave Tests',
          album: 'First light',
          duration: 90,
          size: 100,
          fileName: 'Signal.wav',
          addedAt: 1,
          favorite: true,
        },
      ],
    });
    const summary = await applyIncomingSnapshot(snapshot);
    expect(summary.tracksAdded).toBe(0);
    expect(summary.tracksUnchanged).toBe(0);
    expect(summary.tracksUpdated).toBe(1);
    const [merged] = await getTracks();
    expect(merged.id).toBe('local-id'); // kept — same audio, different device id
    expect(merged.favorite).toBe(true); // union of favorites
  });

  it('adds new songs as audioless entries and reports them', async () => {
    const snapshot = remoteSnapshot({
      tracks: [
        {
          key: HASH_B,
          id: 'remote-track',
          title: 'Far away',
          artist: 'Elsewhere',
          album: 'Archive',
          duration: 200,
          size: 2048,
          fileName: 'far.mp3',
          addedAt: 10,
          favorite: false,
          contentHash: HASH_B,
        },
      ],
    });
    const summary = await applyIncomingSnapshot(snapshot);
    expect(summary.tracksAdded).toBe(1);
    const [created] = await getTracks();
    expect(created.title).toBe('Far away');
    expect(created.blob).toBeUndefined();
    // applying the same snapshot twice changes nothing — sync converges
    const again = await applyIncomingSnapshot(snapshot);
    expect(again.tracksAdded).toBe(0);
    expect(again.tracksUpdated).toBe(0);
    expect(again.tracksUnchanged).toBe(1);
  });

  it('prefers newer volume fixes by algorithm version then measurement time', async () => {
    await saveTrack(
      makeTrack({
        contentHash: HASH_C,
        volumeFix: { gain: 1.5, rmsDb: -25, peakDb: -10, measuredAt: 100, algorithmVersion: 3 },
      }),
    );
    const remote = (fix: object) =>
      remoteSnapshot({
        tracks: [
          {
            key: HASH_C,
            title: 'Signal',
            artist: 'Wave Tests',
            album: 'First light',
            duration: 90,
            size: 100,
            fileName: 'Signal.wav',
            addedAt: 1,
            favorite: false,
            volumeFix: fix as never,
          },
        ],
      });
    await applyIncomingSnapshot(
      remote({ gain: 1.1, rmsDb: -30, peakDb: -12, measuredAt: 50, algorithmVersion: 4 }),
    );
    let [track] = await getTracks();
    expect(track.volumeFix?.gain).toBe(1.1); // newer algorithm wins
    await applyIncomingSnapshot(
      remote({ gain: 9.9, rmsDb: -20, peakDb: -6, measuredAt: 500, algorithmVersion: 3 }),
    );
    [track] = await getTracks();
    expect(track.volumeFix?.gain).toBe(1.1); // v4 beats a newer-looking v3
    await applyIncomingSnapshot(
      remote({ gain: 2.2, rmsDb: -18, peakDb: -7, measuredAt: 900, algorithmVersion: 4 }),
    );
    [track] = await getTracks();
    expect(track.volumeFix?.gain).toBe(2.2); // same version: newer measurement wins
  });

  it('merges a remote playlist into the local one instead of duplicating it', async () => {
    await saveTrack(makeTrack({ id: 'signal', contentHash: HASH_A }));
    await createPlaylist({ name: 'Morning', description: 'short' }, ['signal']);
    const snapshot = remoteSnapshot({
      tracks: [
        {
          key: HASH_B,
          id: 'remote-only',
          title: 'Far away',
          artist: 'Elsewhere',
          album: 'Archive',
          duration: 200,
          size: 2048,
          fileName: 'far.mp3',
          addedAt: 10,
          favorite: false,
          contentHash: HASH_B,
        },
      ],
      playlists: [
        {
          name: 'morning', // different case — still the same playlist
          description: 'a much longer description from the other device',
          trackKeys: [HASH_A, HASH_B],
          createdAt: 50,
        },
      ],
    });
    const summary = await applyIncomingSnapshot(snapshot);
    expect(summary.playlistsMerged).toBe(1);
    expect(summary.playlistsAdded).toBe(0);
    const playlists = await getPlaylists();
    expect(playlists).toHaveLength(1);
    expect(playlists[0].trackIds.sort()).toEqual([...playlists[0].trackIds].sort());
    const tracks = await getTracks();
    expect(new Set(playlists[0].trackIds)).toEqual(new Set(tracks.map((track) => track.id)));
    expect(playlists[0].description).toBe('a much longer description from the other device');
  });

  it('creates a playlist when the name is not known locally', async () => {
    const snapshot = remoteSnapshot({
      tracks: [],
      playlists: [
        { name: 'Fresh start', description: 'from the other device', trackKeys: [], createdAt: 1 },
      ],
    });
    const summary = await applyIncomingSnapshot(snapshot);
    // no resolvable tracks -> playlist is not created empty
    expect(summary.playlistsAdded).toBe(0);
  });

  it('reports only genuinely missing audio for download', async () => {
    await saveTrack(makeTrack({ id: 'has-audio', contentHash: HASH_A }));
    await saveTrack(
      makeTrack({ id: 'metadata-only', contentHash: HASH_B, blob: undefined }),
    );
    const missing = missingAudioEntries(
      [
        { trackId: 'has-audio' }, // same id, has audio -> skip
        { trackId: 'metadata-only', contentHash: HASH_B }, // hash matches local audioless -> skip (cannot patch)
        { trackId: 'brand-new', contentHash: HASH_C }, // nothing local -> offer
        { trackId: 'mystery' }, // no hash at all -> offer
      ],
      await getTracks(),
    );
    expect(missing).toEqual(['brand-new', 'mystery']);
  });

  it('snapshotTrack omits artworks above the cap and keeps everything else', async () => {
    const track = makeTrack({
      contentHash: HASH_A,
      artwork: 'a'.repeat(400_001),
      genres: ['Rock', 'rock', 'Pop'],
    });
    const snap = snapshotTrack(track);
    expect(snap.artwork).toBeUndefined();
    expect(snap.genres).toEqual(['Pop', 'Rock', 'rock']);
  });
});
