import { describe, expect, it } from 'vitest';
import { playlistCoverTiles } from './playlistMosaic';
import type { Playlist, Track } from './types';

const track = (id: string, artwork?: string): Track => ({
  id,
  title: id,
  artist: 'Artist',
  album: 'Album',
  duration: 180,
  fileName: `${id}.mp3`,
  size: 1,
  addedAt: 1,
  favorite: false,
  artwork,
});
const playlist = (...trackIds: string[]): Playlist => ({
  id: 'mix',
  name: 'Mix',
  description: '',
  trackIds,
  createdAt: 1,
  updatedAt: 1,
});
describe('playlist cover mosaic', () => {
  it('uses one tile per available song without inventing repeats', () => {
    expect(playlistCoverTiles(playlist('a', 'b', 'c'), [track('a', 'a.jpg')], true)).toEqual([
      'a.jpg',
    ]);
    expect(
      playlistCoverTiles(
        playlist('a', 'b', 'c'),
        [track('a', 'a.jpg'), track('b', 'b.jpg'), track('c', 'c.jpg')],
        true,
      ),
    ).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
  });
  it('keeps genuinely shared covers for each song', () => {
    expect(
      playlistCoverTiles(
        playlist('a', 'b'),
        [track('a', 'same.jpg'), track('b', 'same.jpg')],
        true,
      ),
    ).toEqual(['same.jpg', 'same.jpg']);
  });
  it('fills the 2 × 2 sleeve from four distinct songs and drops missing covers cleanly', () => {
    const tracks = ['a', 'b', 'c', 'd', 'e'].map((id) => track(id, `${id}.jpg`));
    expect(playlistCoverTiles(playlist('a', 'b', 'c', 'd', 'e'), tracks, true)).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
      'd.jpg',
    ]);
  });
  it('never stretches a sparse personal sleeve beyond its real tiles', () => {
    const tracks = ['a', 'b', 'c', 'd', 'e'].map((id) =>
      track(id, id === 'a' || id === 'b' ? 'shared.jpg' : undefined),
    );
    expect(playlistCoverTiles(playlist('a', 'b', 'c', 'd', 'e'), tracks, true)).toEqual([
      'shared.jpg',
      'shared.jpg',
    ]);
    expect(playlistCoverTiles(playlist('a', 'b', 'c'), [track('a', 'only.jpg')], true)).toEqual([
      'only.jpg',
    ]);
  });
  it('fills four cells cyclically only when more than four covers are available across songs', () => {
    const tracks = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) =>
      track(id, ['a.jpg', 'b.jpg', 'c.jpg', 'a.jpg', 'b.jpg', 'c.jpg'][index]),
    );
    expect(playlistCoverTiles(playlist('a', 'b', 'c', 'd', 'e', 'f'), tracks, true)).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
      'a.jpg',
    ]);
  });
  it('honours offline artwork availability', () => {
    expect(
      playlistCoverTiles(
        playlist('a', 'b'),
        [track('a', 'remote.jpg'), track('b', 'data:image/jpeg;base64,x')],
        false,
      ),
    ).toEqual(['data:image/jpeg;base64,x']);
  });
});
