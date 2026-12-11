import { describe, expect, it } from 'vitest';
import { makeTrack } from '../test/fixtures';
import {
  albumKey,
  artistCredits,
  collectAlbums,
  collectArtists,
  initials,
  primaryArtist,
} from './collections';

describe('local collection grouping', () => {
  it('keeps same-named albums by different artists separate', () => {
    const tracks = [makeTrack({ id: 'one', artist: 'A' }), makeTrack({ id: 'two', artist: 'B' })];
    expect(collectAlbums(tracks)).toHaveLength(2);
    expect(albumKey(tracks[0])).not.toBe(albumKey(tracks[1]));
  });
  it('chooses available embedded artwork and records most recent import without mutating tracks', () => {
    const tracks = [
      makeTrack({ id: 'one', addedAt: 1 }),
      makeTrack({ id: 'two', addedAt: 3, artwork: 'local-cover' }),
    ];
    const album = collectAlbums(tracks)[0];
    expect(album.cover.id).toBe('two');
    expect(album.addedAt).toBe(3);
    expect(album.tracks).toHaveLength(2);
    expect(tracks[0].artwork).toBeUndefined();
  });
  it('derives artist counts and only sums known finite durations', () => {
    const tracks = [
      makeTrack({ artist: 'B', duration: 20 }),
      makeTrack({ id: 'two', artist: 'B', album: 'Other', duration: NaN }),
      makeTrack({ id: 'three', artist: 'A', duration: Infinity }),
    ];
    const artists = collectArtists(tracks);
    expect(artists.map((artist) => artist.name)).toEqual(['A', 'B']);
    expect(artists[1].duration).toBe(20);
    expect(artists[1].albums).toHaveLength(2);
    expect(artists[0].duration).toBe(0);
  });
  it('renders local initials without assuming a portrait exists', () => {
    expect(initials('  Jaime Gaming  ')).toBe('JG');
    expect(initials('Álvaro')).toBe('Á');
    expect(initials('')).toBe('');
  });
});

describe('an artist tag that names two acts', () => {
  it('gives each of them a profile', () => {
    expect(artistCredits('Nils Frahm, Ólafur Arnalds')).toEqual(['Nils Frahm', 'Ólafur Arnalds']);
    expect(artistCredits('A; B')).toEqual(['A', 'B']);
  });

  it('lets the song appear under both', () => {
    const duet = makeTrack({ id: 'duet', artist: 'A, B', title: 'Together' });
    const solo = makeTrack({ id: 'solo', artist: 'B', title: 'Alone' });
    const artists = collectArtists([duet, solo]);
    expect(artists.map((artist) => artist.name)).toEqual(['A', 'B']);
    expect(artists[0].tracks.map((track) => track.id)).toEqual(['duet']);
    expect(artists[1].tracks.map((track) => track.id)).toEqual(['duet', 'solo']);
  });

  it('leaves the names that really contain a comma alone', () => {
    for (const name of ['Earth, Wind & Fire', 'Tyler, the Creator', 'Crosby, Stills & Nash']) {
      expect(artistCredits(name)).toEqual([name]);
    }
  });

  it('protects comma names regardless of stray whitespace', () => {
    for (const input of [
      'Tyler,  the Creator',
      'Tyler, the  Creator',
      'Tyler,\u00A0the Creator',
      'Tyler\u00A0, the Creator',
      'Tyler , the Creator',
      'Tyler\t,\tthe Creator',
      'Earth,  Wind & Fire',
      'EARTH , WIND & FIRE',
    ]) {
      expect(artistCredits(input)).toEqual([input]);
    }
  });

  it('separates explicit collaborations while preserving group names', () => {
    expect(artistCredits('Nils Frahm feat. Ólafur Arnalds')).toEqual([
      'Nils Frahm',
      'Ólafur Arnalds',
    ]);
    expect(artistCredits('Tyler,the Creator, Guest')).toEqual(['Tyler,the Creator', 'Guest']);
    expect(artistCredits('Tyler, the Creator feat. Earth, Wind & Fire')).toEqual([
      'Tyler, the Creator',
      'Earth, Wind & Fire',
    ]);
    expect(artistCredits('A (feat. B, c)')).toEqual(['A', 'B', 'c']);
    expect(artistCredits('Simon & Garfunkel')).toEqual(['Simon & Garfunkel']);
    expect(artistCredits('A Band (One, Two)')).toEqual(['A Band (One, Two)']);
    expect(artistCredits('The Band With No Name')).toEqual(['The Band With No Name']);
    expect(primaryArtist('A, B')).toBe('A');
    expect(primaryArtist('Solo')).toBe('Solo');
  });
});

it('keeps songs but does not create an album from the artist name', () => {
  const song = makeTrack({ album: 'Wave Tests', artist: 'wave tests' });
  expect(collectAlbums([song])).toHaveLength(0);
  expect(collectArtists([song])[0].tracks).toEqual([song]);
  expect(song.album).toBe('Wave Tests');
});

it('keeps songs by different artists together when they share an album artist', () => {
  const songs = [
    makeTrack({
      id: 'first',
      artist: 'Singer A',
      albumArtist: 'Various Artists',
      album: 'Together',
    }),
    makeTrack({
      id: 'second',
      artist: 'Singer B',
      albumArtist: 'Various Artists',
      album: 'Together',
    }),
    makeTrack({ id: 'other', artist: 'Other', album: 'Together' }),
  ];
  const albums = collectAlbums(songs);
  expect(albums).toHaveLength(2);
  expect(albums[0].tracks.map((track) => track.id)).toEqual(['first', 'second']);
  expect(albumKey(songs[0])).toBe(albumKey(songs[1]));
  expect(albumKey(songs[0])).not.toBe(albumKey(songs[2]));
});

it('preserves album artist information in backup-style records', () => {
  const track = makeTrack({
    artist: 'Guest',
    album: 'Compilation',
    albumArtist: 'Various Artists',
  });
  const restored = JSON.parse(JSON.stringify(track));
  expect(albumKey(restored)).toBe(albumKey(track));
});

it('groups case-only artist aliases without changing source metadata', () => {
  const tracks = [
    makeTrack({ id: 'a', artist: 'ARTIST' }),
    makeTrack({ id: 'b', artist: 'Artist' }),
    makeTrack({ id: 'c', artist: 'Other' }),
  ];
  const group = collectArtists(tracks).find((item) => item.name === 'ARTIST')!;
  expect(group.tracks.map((item) => item.id)).toEqual(['a', 'b']);
  expect(tracks[1].artist).toBe('Artist');
  expect(collectArtists(tracks)).toHaveLength(2);
});
