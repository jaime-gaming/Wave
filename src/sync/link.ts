import {
  DEFAULT_CHUNK_BYTES,
  MAX_LIBRARY_ENTRIES,
  MAX_LOAN_TRACK_BYTES,
  MAX_BACKUP_BYTES,
  MAX_SYNC_SNAPSHOT_BYTES,
  SYNC_PROTOCOL_VERSION,
  TransferAssembler,
  paginateLibraryIndex,
  planBackupTransfer,
  planLibrarySync,
  sanitizeBackupName,
  base64ToBytes,
  bytesToBase64,
  sha256Hex,
  SyncError,
  type LibraryEntry,
  type TransferMetadata,
} from './protocol';
import { LoanInbox, PairingSession, type PairingFailure, type PairingState } from './session';
import type { LocalIdentity } from './pairing';
import { keyFingerprint } from './identity';
import { DEFAULT_LOAN_POLICY, type LoanPolicy, type LoanRequest } from './loan';
import { commitLoan, getDevices, saveDevice } from './store';
import type { SyncFrame } from './protocol';
import type { Transport } from './transport';
import { fitSnapshot, parseSnapshot, type SyncSnapshot, type SyncSummary } from './librarySync';

export type LinkStatus =
  | { kind: 'idle' }
  | { kind: 'pairing'; state: PairingState }
  | { kind: 'confirm'; code: string; peerName: string }
  | { kind: 'connected'; peerName: string; peerId: string }
  | { kind: 'failed'; reason: PairingFailure | 'transport' };

export interface PeerLibrary {
  entries: LibraryEntry[];
  complete: boolean;
}

export interface LinkTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration?: number;
  size: number;
  blob: Blob;
  contentHash?: string;
}

export interface LibrarySyncHandlers {
  snapshot: () => Promise<SyncSnapshot>;
  apply: (snapshot: SyncSnapshot) => Promise<SyncSummary>;
}

export interface LoanReceiver {
  (loan: { loanId: string; trackId: string; title?: string; artist?: string }): void;
}

export interface DeviceLinkOptions {
  tracks: () => LinkTrack[];
  name: string;
  deviceId: string;
  policy?: LoanPolicy;
  onStatus?: (status: LinkStatus) => void;
  onLibrary?: (library: PeerLibrary) => void;
  onProgress?: (progress: { received: number; total: number; title?: string } | null) => void;
  onLoaned: LoanReceiver;
  onDeviceSaved?: () => void;
  onError?: (message: string) => void;
  sync?: LibrarySyncHandlers;
  onSyncComplete?: (summary: SyncSummary) => void;
  onSyncProgress?: (progress: { received: number; total: number } | null) => void;
  onBackupOffer?: (offer: { backupId: string; name: string; size: number }) => void;
  onBackupReceived?: (backup: { blob: Blob; name: string }) => void;
  onBackupProgress?: (progress: { received: number; total: number } | null) => void;
  onBackupStatus?: (status: { state: 'saved' | 'aborted' }) => void;
}

export class DeviceLink {
  private identity: LocalIdentity;
  private session?: PairingSession;
  private transport?: Transport;
  private inbox: LoanInbox;
  private sending = new Set<string>();
  private peerEntries: LibraryEntry[] = [];
  private requested = new Map<string, LoanRequest>();
  private incoming: Promise<void> = Promise.resolve();
  private serving: Promise<void> = Promise.resolve();
  private syncAssembler?: TransferAssembler;
  private syncReplyTo?: string;
  private syncing = false;
  private backupAssembler?: TransferAssembler;
  private backupBackupName?: string;
  private pendingBackupSend?: { backupId: string; file: Blob; name: string };

  private constructor(
    private readonly options: DeviceLinkOptions,
    identity: LocalIdentity,
  ) {
    this.identity = identity;
    this.inbox = new LoanInbox(options.policy ?? DEFAULT_LOAN_POLICY);
  }

  static create(options: DeviceLinkOptions, identity: LocalIdentity): DeviceLink {
    return new DeviceLink(options, identity);
  }

  private status(status: LinkStatus) {
    this.options.onStatus?.(status);
  }

  async invite(transport: Transport): Promise<string> {
    this.transport = transport;
    this.bind(transport, 'host');
    this.session = this.buildSession(transport, 'host');
    this.session.start();
    this.status({ kind: 'pairing', state: this.session.state });
    return transport.localCode();
  }

  async join(transport: Transport, code: string): Promise<string | null> {
    this.transport = transport;
    this.bind(transport, 'guest');
    const reply = await transport.acceptCode(code);
    this.session = this.buildSession(transport, 'guest');
    this.session.start();
    this.status({ kind: 'pairing', state: this.session.state });
    return reply;
  }

  confirm() {
    this.session?.confirm();
  }

  async request(entries: LibraryEntry[]) {
    if (!this.session || this.session.state !== 'paired')
      throw new SyncError('not-paired', 'Link a device first.');
    const peerId = this.session.peer?.deviceId;
    if (!peerId) throw new SyncError('not-paired', 'Link a device first.');
    const requests: LoanRequest[] = entries.map((entry) => ({
      loanId: crypto.randomUUID(),
      trackId: entry.trackId,
      deviceId: this.identity.deviceId,
      size: entry.size,
      title: entry.title,
      artist: entry.artist,
    }));

    for (const request of requests) this.requested.set(request.loanId, request);
    for (let offset = 0; offset < requests.length; offset += 40) {
      await this.session.sendFrame({
        type: 'loan-offer',
        requests: requests.slice(offset, offset + 40),
      });
    }
    return requests.length;
  }

  // Announces a backup file to the peer. The file only moves after the peer
  // accepts it, so a linked device can never be pushed a large payload.
  async sendBackup(file: Blob, name: string): Promise<string> {
    if (!this.session || this.session.state !== 'paired')
      throw new SyncError('not-paired', 'Link a device first.');
    if (this.pendingBackupSend)
      throw new SyncError('backup-busy', 'A backup is already waiting to be sent.');
    if (file.size < 1 || file.size > MAX_BACKUP_BYTES)
      throw new SyncError(
        'too-large',
        'Backups sent between devices are limited to 200 MB. Move larger copies by file.',
      );
    const backupId = crypto.randomUUID();
    const safe = sanitizeBackupName(name);
    this.pendingBackupSend = { backupId, file, name: safe };
    await this.session.sendFrame({
      type: 'backup-offer',
      backupId,
      name: safe,
      size: file.size,
    });
    this.options.onBackupProgress?.({ received: 0, total: -1 });
    return backupId;
  }

  async acceptBackup(backupId: string): Promise<void> {
    if (!this.session || this.session.state !== 'paired')
      throw new SyncError('not-paired', 'Link a device first.');
    await this.session.sendFrame({ type: 'backup-accept', backupId });
  }

  async declineBackup(backupId: string): Promise<void> {
    if (!this.session || this.session.state !== 'paired') return;
    this.clearBackupReceive();
    await this.session.sendFrame({ type: 'backup-decline', backupId });
  }

  private clearBackupReceive() {
    this.backupAssembler = undefined;
    this.backupBackupName = undefined;
    this.options.onBackupProgress?.(null);
  }

  private async deliverBackup() {
    const assembler = this.backupAssembler;
    if (!assembler) throw new SyncError('unexpected-backup', 'Unexpected backup marker.');
    const bytes = await assembler.finish();
    const name = sanitizeBackupName(this.backupBackupName);
    this.clearBackupReceive();
    this.options.onBackupReceived?.({
      blob: new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' }),
      name,
    });
    await this.session?.sendFrame({
      type: 'backup-status',
      backupId: assembler.meta.loanId,
      state: 'saved',
    });
    this.options.onBackupStatus?.({ state: 'saved' });
  }

  private async transmitAcceptedBackup(backupId: string) {
    const pending = this.pendingBackupSend;
    const session = this.session;
    if (!pending || pending.backupId !== backupId || !session) return;
    try {
      const bytes = new Uint8Array(await pending.file.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      const meta = planBackupTransfer(backupId, bytes.byteLength, sha256);
      await session.sendFrame({
        type: 'backup-start',
        backupId,
        name: pending.name,
        size: bytes.byteLength,
        sha256,
        chunkSize: meta.chunkSize,
        chunkCount: meta.chunkCount,
      });
      this.options.onBackupProgress?.({ received: 0, total: meta.chunkCount });
      for (let index = 0; index < meta.chunkCount; index++) {
        const start = index * meta.chunkSize;
        await session.sendFrame({
          type: 'backup-chunk',
          backupId,
          index,
          data: bytesToBase64(
            bytes.subarray(start, Math.min(start + meta.chunkSize, bytes.byteLength)),
          ),
        });
        this.options.onBackupProgress?.({ received: index + 1, total: meta.chunkCount });
      }
      await session.sendFrame({ type: 'backup-complete', backupId });
    } catch (error) {
      await session
        .sendFrame({
          type: 'backup-status',
          backupId,
          state: 'aborted',
          reason:
            error instanceof Error ? error.message.slice(0, 200) : 'The backup could not be sent.',
        })
        .catch(() => undefined);
      this.pendingBackupSend = undefined;
      this.options.onBackupProgress?.(null);
      this.options.onBackupStatus?.({ state: 'aborted' });
    }
  }

  async syncLibrary(): Promise<void> {
    if (!this.session || this.session.state !== 'paired')
      throw new SyncError('not-paired', 'Link a device first.');
    if (!this.options.sync)
      throw new SyncError('sync-unsupported', 'This device cannot sync its library.');
    if (this.syncing) throw new SyncError('sync-busy', 'A library sync is already running.');
    this.syncing = true;
    this.options.onSyncProgress?.(null);
    try {
      await this.pushSyncSnapshot(undefined);
    } finally {
      this.syncing = false;
    }
  }

  private async pushSyncSnapshot(replyTo: string | undefined) {
    const sync = this.options.sync;
    const session = this.session;
    if (!sync || !session) return;
    const snapshot = fitSnapshot(await sync.snapshot());
    const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
    if (bytes.byteLength < 1 || bytes.byteLength > MAX_SYNC_SNAPSHOT_BYTES)
      throw new SyncError('too-large', 'The library snapshot is too large to sync.');
    const sha256 = await sha256Hex(bytes);
    const syncId = crypto.randomUUID();
    const meta: TransferMetadata = planLibrarySync(syncId, bytes.byteLength, sha256);
    await session.sendFrame({
      type: 'library-sync',
      syncId,
      size: meta.size,
      sha256,
      chunkSize: meta.chunkSize,
      chunkCount: meta.chunkCount,
      ...(replyTo ? { replyTo } : {}),
    });
    for (let index = 0; index < meta.chunkCount; index++) {
      const start = index * meta.chunkSize;
      await session.sendFrame({
        type: 'library-sync-chunk',
        syncId,
        index,
        data: bytesToBase64(
          bytes.subarray(start, Math.min(start + meta.chunkSize, bytes.byteLength)),
        ),
      });
    }
    await session.sendFrame({ type: 'library-sync-end', syncId });
  }

  close() {
    this.session?.close();
    this.transport?.close();
    this.inbox.abortAll();
    this.requested.clear();
  }

  private buildSession(transport: Transport, role: 'host' | 'guest') {
    const session = new PairingSession({
      role,
      identity: this.identity,
      deviceName: this.options.name,
      platform: 'web',
      send: (payload) => transport.send(payload),
      onState: (state, failure) => {
        if (state === 'paired' && session.peer) {
          void saveDevice({
            deviceId: session.peer.deviceId,
            name: session.peer.name,
            platform: session.peer.platform,
            pairedAt: Date.now(),
            lastSeenAt: Date.now(),
            protocolVersion: SYNC_PROTOCOL_VERSION,
            publicKey: session.peerPublicKey ? keyFingerprint(session.peerPublicKey) : undefined,
          })
            .then(() => this.options.onDeviceSaved?.())
            .catch(() => this.options.onError?.('The device could not be remembered.'));
          this.status({
            kind: 'connected',
            peerName: session.peer.name,
            peerId: session.peer.deviceId,
          });

          void this.sendLibrary(session).catch(() =>
            this.options.onError?.('The library could not be sent.'),
          );
        } else if (state === 'failed')
          this.status({ kind: 'failed', reason: failure ?? 'transport' });
      },
      onSas: (code) => {
        void this.confirmIfKnown(session, code);
      },
      onFrame: (frame) => {
        if (frame.type === 'loan-offer') {
          this.serving = this.serving.then(() => this.onFrame(frame));
        } else {
          this.incoming = this.incoming.then(() => this.onFrame(frame));
        }
      },
    });
    return session;
  }

  private async confirmIfKnown(session: PairingSession, code: string) {
    const peerId = session.peer?.deviceId;
    const key = session.peerPublicKey ? keyFingerprint(session.peerPublicKey) : undefined;
    if (peerId && key) {
      try {
        const known = (await getDevices()).find((device) => device.deviceId === peerId);
        if (known?.protocolVersion === SYNC_PROTOCOL_VERSION && known.publicKey === key) {
          session.confirm();
          return;
        }
      } catch {}
    }
    if (this.session !== session || session.state !== 'awaiting-confirmation') return;
    this.status({
      kind: 'confirm',
      code,
      peerName: session.peer?.name ?? 'the other device',
    });
  }

  private bind(transport: Transport, role: 'host' | 'guest') {
    transport.receive((payload) => void this.session?.receive(payload));
    transport.onState((state) => {
      if (state === 'closed' && this.session && this.session.state !== 'closed')
        this.status({ kind: 'failed', reason: 'transport' });
      void role;
    });
  }

  private async sendLibrary(session: PairingSession) {
    const entries = this.options
      .tracks()
      .filter((track) => track.blob.size > 0 && track.blob.size <= MAX_LOAN_TRACK_BYTES)
      .slice(0, MAX_LIBRARY_ENTRIES)
      .map((track) => ({
        trackId: track.id,
        title: track.title.slice(0, 200),
        artist: track.artist.slice(0, 200),
        album: track.album.slice(0, 200),
        duration:
          Number.isFinite(track.duration) && (track.duration as number) > 0
            ? (track.duration as number)
            : 0,
        size: track.blob.size,
        ...(track.contentHash ? { contentHash: track.contentHash } : {}),
      }));
    for (const page of paginateLibraryIndex(entries, 30 * 1024)) await session.sendFrame(page);
  }

  private async onFrame(frame: SyncFrame) {
    try {
      if (frame.type === 'library-index') {
        if (this.peerEntries.length + frame.entries.length > MAX_LIBRARY_ENTRIES)
          throw new SyncError('too-many-entries', 'The other device sent too many songs.');
        this.peerEntries.push(...frame.entries);
        this.options.onLibrary?.({ entries: [...this.peerEntries], complete: frame.complete });
        if (frame.complete) this.peerEntries = [];
      } else if (frame.type === 'library-sync') {
        if (!this.options.sync)
          throw new SyncError('sync-unsupported', 'This device cannot apply a library sync.');
        if (this.syncAssembler)
          throw new SyncError('sync-busy', 'A library sync is already in progress.');
        this.syncAssembler = new TransferAssembler(
          planLibrarySync(frame.syncId, frame.size, frame.sha256, frame.chunkSize),
        );
        this.syncReplyTo = frame.replyTo;
        this.options.onSyncProgress?.({ received: 0, total: frame.chunkCount });
      } else if (frame.type === 'library-sync-chunk') {
        const assembler = this.syncAssembler;
        if (!assembler || assembler.meta.loanId !== frame.syncId)
          throw new SyncError('unexpected-sync', 'Unexpected sync chunk.');
        assembler.push(frame.index, base64ToBytes(frame.data));
        this.options.onSyncProgress?.({
          received: assembler.receivedChunks,
          total: assembler.meta.chunkCount,
        });
      } else if (frame.type === 'library-sync-end') {
        const assembler = this.syncAssembler;
        if (!assembler || assembler.meta.loanId !== frame.syncId)
          throw new SyncError('unexpected-sync', 'Unexpected sync marker.');
        const bytes = await assembler.finish();
        this.syncAssembler = undefined;
        const replyTo = this.syncReplyTo;
        this.syncReplyTo = undefined;
        const snapshot = parseSnapshot(new TextDecoder().decode(bytes));
        const summary = await this.options.sync?.apply(snapshot);
        if (!summary)
          throw new SyncError('sync-unsupported', 'This device cannot apply a library sync.');
        await this.session?.sendFrame({
          type: 'library-sync-result',
          syncId: frame.syncId,
          ...summary,
        });
        this.options.onSyncComplete?.(summary);
        this.options.onSyncProgress?.(null);
        const changed =
          summary.tracksAdded +
          summary.tracksUpdated +
          summary.playlistsAdded +
          summary.playlistsMerged;
        if (!replyTo && changed > 0) await this.pushSyncSnapshot(frame.syncId);
      } else if (frame.type === 'library-sync-result') {
        this.options.onSyncComplete?.({
          tracksAdded: frame.tracksAdded,
          tracksUpdated: frame.tracksUpdated,
          tracksUnchanged: frame.tracksUnchanged,
          playlistsAdded: frame.playlistsAdded,
          playlistsMerged: frame.playlistsMerged,
        });
        this.options.onSyncProgress?.(null);
      } else if (frame.type === 'backup-offer') {
        if (this.backupAssembler)
          throw new SyncError('backup-busy', 'A backup is already being received.');
        this.options.onBackupOffer?.({
          backupId: frame.backupId,
          name: frame.name,
          size: frame.size,
        });
      } else if (frame.type === 'backup-accept') {
        await this.transmitAcceptedBackup(frame.backupId);
      } else if (frame.type === 'backup-decline') {
        this.pendingBackupSend = undefined;
        this.options.onBackupProgress?.(null);
        this.options.onBackupStatus?.({ state: 'aborted' });
      } else if (frame.type === 'backup-start') {
        if (this.backupAssembler)
          throw new SyncError('backup-busy', 'A backup is already being received.');
        this.backupAssembler = new TransferAssembler(
          planBackupTransfer(frame.backupId, frame.size, frame.sha256, frame.chunkSize),
        );
        this.backupBackupName = frame.name;
        this.options.onBackupProgress?.({ received: 0, total: frame.chunkCount });
      } else if (frame.type === 'backup-chunk') {
        const assembler = this.backupAssembler;
        if (!assembler || assembler.meta.loanId !== frame.backupId)
          throw new SyncError('unexpected-backup', 'Unexpected backup chunk.');
        assembler.push(frame.index, base64ToBytes(frame.data));
        this.options.onBackupProgress?.({
          received: assembler.receivedChunks,
          total: assembler.meta.chunkCount,
        });
      } else if (frame.type === 'backup-complete') {
        if (!this.backupAssembler || this.backupAssembler.meta.loanId !== frame.backupId)
          throw new SyncError('unexpected-backup', 'Unexpected backup marker.');
        try {
          await this.deliverBackup();
        } catch (error) {
          this.clearBackupReceive();
          await this.session
            ?.sendFrame({
              type: 'backup-status',
              backupId: frame.backupId,
              state: 'aborted',
              reason:
                error instanceof Error
                  ? error.message.slice(0, 200)
                  : 'The backup could not be read.',
            })
            .catch(() => undefined);
          throw error;
        }
      } else if (frame.type === 'backup-status') {
        this.pendingBackupSend = undefined;
        this.options.onBackupProgress?.(null);
        this.options.onBackupStatus?.({ state: frame.state });
      } else if (frame.type === 'loan-offer') {
        for (const request of frame.requests) await this.serve(request);
      } else if (frame.type === 'transfer-start') {
        const request = this.requested.get(frame.loanId);
        if (!request || request.trackId !== frame.trackId || request.size !== frame.size)
          throw new SyncError('unrequested-transfer', 'The other device sent an unrequested song.');
        this.inbox.begin(frame);
        this.options.onProgress?.({
          received: 0,
          total: frame.chunkCount,
          title: frame.trackId,
        });
      } else if (frame.type === 'transfer-chunk') {
        this.inbox.push(frame);
        this.options.onProgress?.({
          received: this.inbox.progress(frame.loanId)?.received ?? 0,
          total: this.inbox.progress(frame.loanId)?.total ?? 0,
        });
      } else if (frame.type === 'transfer-complete') {
        const { meta, bytes } = await this.inbox.complete(frame.loanId);
        const request = this.requested.get(frame.loanId);
        if (!request) throw new SyncError('unrequested-transfer', 'The song was not requested.');
        await commitLoan(
          {
            loanId: meta.loanId,
            trackId: meta.trackId,
            deviceId: this.session?.peer?.deviceId ?? 'peer',
            size: meta.size,
            title: request.title,
            artist: request.artist,
          },
          bytes,
          this.options.policy ?? DEFAULT_LOAN_POLICY,
          Date.now(),
          meta.mime ?? 'application/octet-stream',
          frame.sha256,
        );
        this.requested.delete(frame.loanId);
        this.options.onLoaned({
          loanId: meta.loanId,
          trackId: meta.trackId,
          title: request.title,
          artist: request.artist,
        });
        this.options.onProgress?.(null);
      } else if (frame.type === 'transfer-abort') {
        this.inbox.abort(frame.loanId);
        this.requested.delete(frame.loanId);
        this.options.onProgress?.(null);
      }
    } catch (error) {
      this.inbox.abortAll();
      this.requested.clear();
      this.peerEntries = [];
      this.syncAssembler = undefined;
      this.syncReplyTo = undefined;
      this.pendingBackupSend = undefined;
      this.clearBackupReceive();
      this.options.onProgress?.(null);
      this.options.onSyncProgress?.(null);
      this.options.onError?.(
        error instanceof SyncError ? error.message : 'A song could not be transferred.',
      );
    }
  }

  private async serve(request: LoanRequest) {
    const session = this.session;
    const track = this.options.tracks().find((candidate) => candidate.id === request.trackId);
    if (!session || !track || this.sending.has(request.loanId)) return;
    this.sending.add(request.loanId);
    try {
      const bytes = new Uint8Array(await track.blob.arrayBuffer());
      if (bytes.byteLength !== request.size) throw new SyncError('size', 'File changed size.');
      const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
      const sha256 = [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
      const chunkCount = Math.ceil(bytes.byteLength / DEFAULT_CHUNK_BYTES);
      await session.sendFrame({
        type: 'transfer-start',
        loanId: request.loanId,
        trackId: request.trackId,
        size: request.size,
        sha256,
        chunkSize: DEFAULT_CHUNK_BYTES,
        chunkCount,
        mime: /^(audio\/[a-z0-9.+-]+|application\/octet-stream)$/u.test(track.blob.type)
          ? track.blob.type
          : 'application/octet-stream',
      });
      for (let index = 0; index < chunkCount; index++) {
        const slice = bytes.subarray(
          index * DEFAULT_CHUNK_BYTES,
          (index + 1) * DEFAULT_CHUNK_BYTES,
        );
        let binary = '';
        for (const byte of slice) binary += String.fromCharCode(byte);
        await session.sendFrame({
          type: 'transfer-chunk',
          loanId: request.loanId,
          index,
          data: btoa(binary),
        });
      }
      await session.sendFrame({ type: 'transfer-complete', loanId: request.loanId, sha256 });
    } catch (error) {
      await session
        .sendFrame({
          type: 'transfer-abort',
          loanId: request.loanId,
          reason: error instanceof Error ? error.message.slice(0, 200) : 'Transfer failed',
        })
        .catch(() => undefined);
    } finally {
      this.sending.delete(request.loanId);
    }
  }
}
