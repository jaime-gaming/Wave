import { Blob as NativeBlob } from 'node:buffer';
import { beforeEach, describe, expect, it } from 'vitest';
import { DeviceLink, type LinkTrack } from './link';
import { createIdentity } from './pairing';
import { clearSyncStore } from './store';
import { memoryPair, settle } from './testUtils';

const noTracks: LinkTrack[] = [];

beforeEach(async () => {
  await clearSyncStore();
});

async function linkedPair() {
  const pair = memoryPair();
  const hostIdentity = await createIdentity();
  const guestIdentity = await createIdentity();
  const events: {
    hostStatus: string[];
    guestStatus: string[];
    offers: { backupId: string; name: string; size: number }[];
    received: { blob: Blob; name: string }[];
    guestProgress: { received: number; total: number }[];
  } = {
    hostStatus: [],
    guestStatus: [],
    offers: [],
    received: [],
    guestProgress: [],
  };
  const base = {
    tracks: () => noTracks,
    deviceId: '',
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
      onBackupStatus: ({ state }) => events.hostStatus.push(state),
    },
    hostIdentity,
  );
  const guest = DeviceLink.create(
    {
      ...base,
      name: 'Guest',
      deviceId: guestIdentity.deviceId,
      onBackupOffer: (offer) => events.offers.push(offer),
      onBackupReceived: (backup) => events.received.push(backup),
      onBackupProgress: (progress) => {
        if (progress) events.guestProgress.push(progress);
      },
      onBackupStatus: ({ state }) => events.guestStatus.push(state),
    },
    guestIdentity,
  );
  await host.invite(pair.host);
  await guest.join(pair.guest, 'offer-code');
  await settle();
  host.confirm();
  guest.confirm();
  await settle();
  return { host, guest, events };
}

describe('sending a backup over a linked pair', () => {
  it('moves the file only after the peer accepts and arrives byte-identical', async () => {
    const { host, guest, events } = await linkedPair();
    const payload = new Uint8Array(160 * 1024).map((_, index) => index % 251);
    const file = new NativeBlob([payload], { type: 'application/octet-stream' }) as unknown as Blob;

    await host.sendBackup(file, 'Wave-library.wavebackup');
    await settle();
    // nothing transferred yet: the guest must see the offer first
    expect(events.offers).toHaveLength(1);
    expect(events.offers[0].name).toBe('Wave-library.wavebackup');
    expect(events.offers[0].size).toBe(payload.byteLength);
    expect(events.received).toHaveLength(0);

    await guest.acceptBackup(events.offers[0].backupId);
    await settle();
    expect(events.received).toHaveLength(1);
    const restored = new Uint8Array(await events.received[0].blob.arrayBuffer());
    expect(restored).toEqual(payload);
    expect(events.received[0].name).toBe('Wave-library.wavebackup');
    expect(events.guestStatus).toContain('saved');
    expect(events.hostStatus).toContain('saved');
    expect(events.guestProgress.at(-1)?.received).toBe(events.guestProgress.at(-1)?.total);
    host.close();
    guest.close();
  });

  it('does not move the file when the peer declines', async () => {
    const { host, guest, events } = await linkedPair();
    const file = new NativeBlob([new Uint8Array(1024)]) as unknown as Blob;
    await host.sendBackup(file, 'Wave-library.wavebackup');
    await settle();
    expect(events.offers).toHaveLength(1);
    await guest.declineBackup(events.offers[0].backupId);
    await settle();
    expect(events.received).toHaveLength(0);
    expect(events.hostStatus).toContain('aborted');
    host.close();
    guest.close();
  });
});
