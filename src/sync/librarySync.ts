import type { Playlist, Track } from '../domain/types';
import type { Lyrics } from '../domain/lyrics';
import type { VolumeFix } from '../audio/volumeFix';
import {
  getPlaylists,
  getTracks,
  saveTrack,
  createPlaylist,
  updatePlaylist,
} from '../data/library';

export const SYNC_SNAPSHOT_FORMAT = 'wave-sync-1';
export const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
export const MAX_SYNC_TRACKS = 20_000;
const MAX_ARTWORK_CHARS = 400_000;

export interface SyncTrack {
  key: string;
  id?: string;
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  duration: number;
  size: number;
  fileName: string;
  addedAt: number;
  favorite: boolean;
  source?: 'local' | 'youtube';
  videoId?: string;
  youtubeOnly?: boolean;
  artwork?: string;
  genres?: string[];
  year?: number;
  editedAt?: number;
  volumeFix?: VolumeFix;
  lyrics?: Lyrics;
  contentHash?: string;
}

export interface SyncPlaylist {
  name: string;
  description: string;
  trackKeys: string[];
  createdAt: number;
}

export interface SyncSnapshot {
  format: typeof SYNC_SNAPSHOT_FORMAT;
  deviceId: string;
  sentAt: number;
  tracks: SyncTrack[];
  playlists: SyncPlaylist[];
}

export interface SyncSummary {
  tracksAdded: number;
  tracksUpdated: number;
  tracksUnchanged: number;
  playlistsAdded: number;
  playlistsMerged: number;
}

export function trackKey(track: { id: string; contentHash?: string }): string {
  return track.contentHash ? track.contentHash : `id:${track.id}`;
}

// Songs without a content hash can only be recognised by their content: the
// id is local to each device, so matching on it would duplicate a song on
// every sync. Size plus the credited album identically fingerprint the same
// audio file in practice.
const norm = (value: string) => value.trim().toLowerCase().replace(/\s+/gu, ' ');
export function audioFingerprint(track: {
  title: string;
  artist: string;
  album: string;
  size: number;
}): string {
  return [norm(track.title), norm(track.artist), norm(track.album), track.size].join('|');
}

function snapshotLyrics(lyrics: Track['lyrics']): Lyrics | undefined {
  if (!lyrics || !Array.isArray(lyrics.lines) || lyrics.lines.length === 0) return undefined;
  return lyrics;
}

export function snapshotTrack(track: Track): SyncTrack {
  const snapshot: SyncTrack = {
    key: trackKey(track),
    id: track.id,
    title: track.title.slice(0, 500),
    artist: track.artist.slice(0, 500),
    album: track.album.slice(0, 500),
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    size: Number.isFinite(track.size) ? track.size : 0,
    fileName: track.fileName.slice(0, 500),
    addedAt: track.addedAt,
    favorite: !!track.favorite,
  };
  if (track.albumArtist) snapshot.albumArtist = track.albumArtist.slice(0, 500);
  if (track.source) snapshot.source = track.source;
  if (track.videoId) snapshot.videoId = track.videoId;
  if (track.youtubeOnly) snapshot.youtubeOnly = true;
  if (track.artwork && track.artwork.length <= MAX_ARTWORK_CHARS) snapshot.artwork = track.artwork;
  if (track.genres?.length) snapshot.genres = [...new Set(track.genres)].sort();
  if (typeof track.year === 'number' && Number.isFinite(track.year)) snapshot.year = track.year;
  if (typeof track.editedAt === 'number' && Number.isFinite(track.editedAt))
    snapshot.editedAt = track.editedAt;
  if (track.volumeFix) snapshot.volumeFix = track.volumeFix;
  const lyrics = snapshotLyrics(track.lyrics);
  if (lyrics) snapshot.lyrics = lyrics;
  if (track.contentHash) snapshot.contentHash = track.contentHash;
  return snapshot;
}

export interface BuildOptions {
  tracks: Track[];
  playlists: Playlist[];
  deviceId: string;
  now?: number;
}

export function buildSnapshot({ tracks, playlists, deviceId, now }: BuildOptions): SyncSnapshot {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const syncTracks = tracks.slice(0, MAX_SYNC_TRACKS).map(snapshotTrack);
  const syncPlaylists: SyncPlaylist[] = [];
  for (const playlist of playlists) {
    if (playlist.source && playlist.source !== 'personal') continue;
    const trackKeys: string[] = [];
    for (const id of playlist.trackIds) {
      const track = byId.get(id);
      if (track) trackKeys.push(trackKey(track));
    }
    syncPlaylists.push({
      name: playlist.name.slice(0, 200),
      description: (playlist.description ?? '').slice(0, 2000),
      trackKeys,
      createdAt: playlist.createdAt,
    });
  }
  return {
    format: SYNC_SNAPSHOT_FORMAT,
    deviceId,
    sentAt: now ?? Date.now(),
    tracks: syncTracks,
    playlists: syncPlaylists,
  };
}

export function snapshotBytes(snapshot: SyncSnapshot): number {
  return new TextEncoder().encode(JSON.stringify(snapshot)).byteLength;
}

// Trim the snapshot to fit the byte budget: drop artworks first, then the
// oldest tracks, so a huge library still converges on metadata.
export function fitSnapshot(snapshot: SyncSnapshot): SyncSnapshot {
  if (snapshotBytes(snapshot) <= MAX_SNAPSHOT_BYTES) return snapshot;
  const noArt = {
    ...snapshot,
    tracks: snapshot.tracks.map((track) => {
      const rest = { ...track };
      delete rest.artwork;
      return rest;
    }),
  };
  if (snapshotBytes(noArt) <= MAX_SNAPSHOT_BYTES) return noArt;
  const ordered = [...noArt.tracks].sort((a, b) => b.addedAt - a.addedAt);
  const keep: typeof ordered = [];
  let bytes = 0;
  for (const track of ordered) {
    const size = new TextEncoder().encode(JSON.stringify(track)).byteLength;
    if (bytes + size > MAX_SNAPSHOT_BYTES * 0.9) continue;
    bytes += size;
    keep.push(track);
  }
  keep.sort((a, b) => a.addedAt - b.addedAt);
  const keys = new Set(keep.map((track) => track.key));
  return {
    ...noArt,
    tracks: keep,
    playlists: noArt.playlists.map((playlist) => ({
      ...playlist,
      trackKeys: playlist.trackKeys.filter((key) => keys.has(key)),
    })),
  };
}

export function parseSnapshot(raw: string): SyncSnapshot {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('The sync data could not be read.');
  }
  const snapshot = value as Partial<SyncSnapshot>;
  if (
    !snapshot ||
    snapshot.format !== SYNC_SNAPSHOT_FORMAT ||
    !Array.isArray(snapshot.tracks) ||
    !Array.isArray(snapshot.playlists) ||
    typeof snapshot.deviceId !== 'string' ||
    !Number.isFinite(snapshot.sentAt)
  ) {
    throw new Error('The sync data is not a Wave sync snapshot.');
  }
  if (snapshot.tracks.length > MAX_SYNC_TRACKS) throw new Error('The sync snapshot is too large.');
  for (const track of snapshot.tracks) {
    if (
      !track ||
      typeof track.key !== 'string' ||
      track.key.length > 100 ||
      typeof track.title !== 'string' ||
      typeof track.artist !== 'string' ||
      typeof track.album !== 'string' ||
      typeof track.fileName !== 'string' ||
      !Number.isFinite(track.duration) ||
      !Number.isFinite(track.addedAt) ||
      typeof track.favorite !== 'boolean'
    ) {
      throw new Error('The sync snapshot carries a malformed song record.');
    }
  }
  return snapshot as SyncSnapshot;
}

const pickFix = (left?: VolumeFix, right?: VolumeFix): VolumeFix | undefined => {
  if (!left) return right;
  if (!right) return left;
  const a = left.algorithmVersion ?? 1;
  const b = right.algorithmVersion ?? 1;
  if (a !== b) return a > b ? left : right;
  return (left.measuredAt ?? 0) >= (right.measuredAt ?? 0) ? left : right;
};

const nonEmpty = (value: string | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0;

export function mergeRemoteTrack(local: Track, remote: SyncTrack): Track {
  const remoteNewer = (remote.editedAt ?? 0) > (local.editedAt ?? 0);
  const mergedGenres = [...new Set([...(local.genres ?? []), ...(remote.genres ?? [])])].sort();
  const merged: Track = {
    ...local,
    title: remoteNewer ? remote.title : local.title,
    artist: remoteNewer ? remote.artist : local.artist,
    album: remoteNewer ? remote.album : local.album,
    albumArtist:
      remote.albumArtist && nonEmpty(remote.albumArtist)
        ? remoteNewer || !nonEmpty(local.albumArtist)
          ? remote.albumArtist
          : local.albumArtist
        : local.albumArtist,
    favorite: local.favorite || remote.favorite,
    addedAt: Math.min(local.addedAt, remote.addedAt),
    duration: local.duration > 0 ? local.duration : remote.duration,
    size: Math.max(local.size, remote.size),
    editedAt: Math.max(local.editedAt ?? 0, remote.editedAt ?? 0) || undefined,
    artwork: local.artwork ?? remote.artwork,
    genres: mergedGenres.length ? mergedGenres : undefined,
    year: local.year ?? remote.year,
    volumeFix: pickFix(local.volumeFix, remote.volumeFix),
    lyrics: remoteNewer ? (remote.lyrics ?? local.lyrics) : (local.lyrics ?? remote.lyrics),
    contentHash: local.contentHash ?? remote.contentHash,
  };
  return merged;
}

export function sameTrack(left: Track, right: Track): boolean {
  return (
    left.title === right.title &&
    left.artist === right.artist &&
    left.album === right.album &&
    left.albumArtist === right.albumArtist &&
    left.favorite === right.favorite &&
    left.addedAt === right.addedAt &&
    left.duration === right.duration &&
    left.size === right.size &&
    left.editedAt === right.editedAt &&
    left.artwork === right.artwork &&
    left.year === right.year &&
    JSON.stringify([...(left.genres ?? [])].sort()) ===
      JSON.stringify([...(right.genres ?? [])].sort()) &&
    JSON.stringify(left.volumeFix ?? null) === JSON.stringify(right.volumeFix ?? null) &&
    JSON.stringify(left.lyrics ?? null) === JSON.stringify(right.lyrics ?? null)
  );
}

export function syncedTrackId(key: string, existing: Set<string>): string {
  const sanitized = key.replace(/[^A-Za-z0-9_-]/gu, '-').slice(0, 64);
  let id = `sync-${sanitized}`;
  let counter = 2;
  while (existing.has(id)) id = `sync-${sanitized}-${counter++}`;
  return id;
}

export function materializeTrack(remote: SyncTrack, existing: Set<string>): Track {
  const id = syncedTrackId(remote.key, existing);
  return {
    id,
    title: remote.title,
    artist: remote.artist,
    album: remote.album,
    albumArtist: remote.albumArtist,
    duration: remote.duration,
    fileName: remote.fileName,
    size: remote.size,
    addedAt: remote.addedAt,
    favorite: remote.favorite,
    source: remote.source ?? 'local',
    videoId: remote.videoId,
    youtubeOnly: remote.youtubeOnly,
    artwork: remote.artwork,
    genres: remote.genres,
    year: remote.year,
    editedAt: remote.editedAt,
    volumeFix: remote.volumeFix,
    lyrics: remote.lyrics,
    contentHash: remote.contentHash,
  };
}

export async function applyIncomingSnapshot(snapshot: SyncSnapshot): Promise<SyncSummary> {
  const local = await getTracks();
  const byKey = new Map<string, Track>();
  for (const track of local) byKey.set(trackKey(track), track);
  const byFingerprint = new Map<string, Track>();
  for (const track of local) {
    if (!track.contentHash) {
      const fp = audioFingerprint(track);
      if (!byFingerprint.has(fp)) byFingerprint.set(fp, track);
    }
  }
  const existingIds = new Set(local.map((track) => track.id));
  const keyToId = new Map<string, string>();
  for (const track of local) keyToId.set(trackKey(track), track.id);

  const summary: SyncSummary = {
    tracksAdded: 0,
    tracksUpdated: 0,
    tracksUnchanged: 0,
    playlistsAdded: 0,
    playlistsMerged: 0,
  };
  const toPersist: Track[] = [];
  for (const remote of snapshot.tracks) {
    const match =
      byKey.get(remote.key) ??
      (remote.contentHash ? undefined : byFingerprint.get(audioFingerprint(remote))) ??
      (remote.id ? local.find((t) => t.id === remote.id) : undefined);
    if (match) {
      const merged = mergeRemoteTrack(match, remote);
      if (sameTrack(match, merged)) {
        summary.tracksUnchanged += 1;
      } else {
        toPersist.push(merged);
        summary.tracksUpdated += 1;
      }
      keyToId.set(remote.key, match.id);
    } else {
      const created = materializeTrack(remote, existingIds);
      existingIds.add(created.id);
      byKey.set(remote.key, created);
      keyToId.set(remote.key, created.id);
      toPersist.push(created);
      summary.tracksAdded += 1;
    }
  }
  for (const track of toPersist) await saveTrack(track);

  const localPlaylists = await getPlaylists();
  for (const remotePlaylist of snapshot.playlists) {
    const name = remotePlaylist.name.trim();
    if (!name) continue;
    const trackIds = remotePlaylist.trackKeys
      .map((key) => keyToId.get(key))
      .filter((id): id is string => !!id);
    const match = localPlaylists.find(
      (playlist) => playlist.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (match) {
      const known = new Set(match.trackIds);
      const additions = trackIds.filter((id) => !known.has(id));
      if (additions.length) {
        await updatePlaylist(match.id, { type: 'add', ids: additions });
        summary.playlistsMerged += 1;
      }
      const remoteDescription = remotePlaylist.description.trim();
      if (remoteDescription.length > (match.description?.length ?? 0)) {
        await updatePlaylist(match.id, {
          type: 'details',
          details: {
            name: match.name,
            description: remoteDescription,
            artwork: match.artwork,
            source: match.source,
          },
        });
        if (!additions.length) summary.playlistsMerged += 1;
      }
    } else if (trackIds.length) {
      await createPlaylist({ name, description: remotePlaylist.description }, trackIds);
      summary.playlistsAdded += 1;
    }
  }
  return summary;
}

// Entries from the peer's index that this device cannot play locally and that
// the peer can serve as a loan. Track ids are only unique per device, so audio
// matching prefers the content hash when both sides know it.
export function missingAudioEntries(
  peerEntries: { trackId: string; contentHash?: string }[],
  local: Track[],
): string[] {
  const localIds = new Set(local.map((track) => track.id));
  const localAudioIds = new Set(
    local.filter((track) => track.blob || track.source === 'youtube').map((track) => track.id),
  );
  const localHashes = new Set(
    local
      .filter((track) => (track.blob || track.source === 'youtube') && track.contentHash)
      .map((track) => track.contentHash),
  );
  const missing: string[] = [];
  for (const entry of peerEntries) {
    if (localAudioIds.has(entry.trackId)) continue;
    if (localIds.has(entry.trackId)) continue; // metadata is here; loans cannot patch audio
    if (entry.contentHash && localHashes.has(entry.contentHash)) continue;
    missing.push(entry.trackId);
  }
  return missing;
}
