import { beforeEach, describe, expect, it } from 'vitest';
import { DeviceLink, type LinkTrack } from './link';
import { createIdentity } from './pairing';
import { memoryPair, settle } from './testUtils';
import { clearSyncStore } from './store';
import {
  SYNC_SNAPSHOT_FORMAT,
  type SyncSnapshot,
  type SyncSummary,
} from './librarySync';

const noTracks: LinkTrack[] = [];

const snapshotOf = (deviceId: string, titles: string[]): SyncSnapshot => ({
  format: SYNC_SNAPSHOT_FORMAT,
  deviceId,
  sentAt: Date.now(),
  tracks: titles.map((title, index) => ({
    key: `hash-${title}`,
    title,
    artist: 'Tests',
    album: 'Sync',
    duration: 100 + index,
    size: 1000 + index,
    fileName: `${title}.wav`,
    addedAt: index + 1,
    favorite: false,
  })),
  playlists: [],
});

const emptySummary: SyncSummary = {
  tracksAdded: 0,
  tracksUpdated: 0,
  tracksUnchanged: 0,
  playlistsAdded: 0,
  playlistsMerged: 0,
};

beforeEach(async () => {
  await clearSyncStore();
});

async function linkedPair(
  hostLibrary: SyncSnapshot,
  guestLibrary: SyncSnapshot,
  applied: SyncSnapshot[] = [],
) {
  const pair = memoryPair();
  const hostIdentity = await createIdentity();
  const guestIdentity = await createIdentity();
  const results: { host: SyncSummary[]; guest: SyncSummary[] } = { host: [], guest: [] };
  const base = {
    tracks: () => noTracks,
    name: 'Device',
    deviceId: 'device',
    onLoaned: () => undefined,
    onError: (message: string) => {
      throw new Error(`link error: ${message}`);
    },
  };
  const host = DeviceLink.create(
    {
      ...base,
      name: 'Host',
      deviceId: hostIdentity.deviceId,
      sync: {
        snapshot: () => Promise.resolve(hostLibrary),
        apply: (snapshot) => {
          applied.push(snapshot);
          return Promise.resolve(emptySummary);
        },
      },
      onSyncComplete: (summary) => results.host.push(summary),
    },
    hostIdentity,
  );
  const guest = DeviceLink.create(
    {
      ...base,
      name: 'Guest',
      deviceId: guestIdentity.deviceId,
      sync: {
        snapshot: () => Promise.resolve(guestLibrary),
        apply: (snapshot) => {
          applied.push(snapshot);
          return Promise.resolve({ ...emptySummary, tracksAdded: snapshot.tracks.length });
        },
      },
      onSyncComplete: (summary) => results.guest.push(summary),
    },
    guestIdentity,
  );
  await host.invite(pair.host);
  await guest.join(pair.guest, 'offer-code');
  await settle();
  host.confirm();
  guest.confirm();
  await settle();
  return { host, guest, results };
}

describe('library sync over a linked pair', () => {
  it('carries the snapshot both ways and reports summaries', async () => {
    const applied: SyncSnapshot[] = [];
    const { host, guest, results } = await linkedPair(
      snapshotOf('host', ['Only on host']),
      snapshotOf('guest', ['Only on guest', 'Shared']),
      applied,
    );
    await host.syncLibrary();
    await settle();

    // the guest applied the host's snapshot
    const onGuest = applied.find((snapshot) => snapshot.deviceId === 'host');
    expect(onGuest?.tracks.map((track) => track.title)).toEqual(['Only on host']);
    // ...and, because the merge added something, the guest pushed its own
    // snapshot back so the host converges too
    const onHost = applied.find((snapshot) => snapshot.deviceId === 'guest');
    expect(onHost?.tracks.map((track) => track.title)).toEqual(['Only on guest', 'Shared']);
    // both sides ended with a completion callback
    expect(results.host.length).toBeGreaterThan(0);
    expect(results.guest.length).toBeGreaterThan(0);
    host.close();
    guest.close();
  });

  it('refuses to sync before pairing', async () => {
    const identity = await createIdentity();
    const pair = memoryPair();
    const link = DeviceLink.create(
      {
        tracks: () => noTracks,
        name: 'Lone',
        deviceId: identity.deviceId,
        onLoaned: () => undefined,
        sync: {
          snapshot: () => Promise.resolve(snapshotOf('x', ['x'])),
          apply: () => Promise.resolve(emptySummary),
        },
      },
      identity,
    );
    await expect(link.syncLibrary()).rejects.toThrow('Link a device first.');
    void pair;
    link.close();
  });
});
