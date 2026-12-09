import { describe, expect, it } from 'vitest';
import {
  bestRelease,
  catalogueQuery,
  detailsPatch,
  needsDetails,
  scoreRelease,
  type CatalogueRelease,
} from './catalogue';
import { makeTrack } from '../test/fixtures';

const release: CatalogueRelease = {
  title: 'Says',
  artist: 'Nils Frahm',
  album: 'Spaces',
  year: 2013,
  genre: 'Electronic',
  duration: 214,
  artworkUrl: 'https://example.test/600x600bb.jpg',
};

describe('deciding what is worth asking about', () => {
  it('notices a song that does not know what it is', () => {
    expect(needsDetails(makeTrack({ title: 'Track 03', fileName: 'Track 03.mp3' }))).toBe(true);
    expect(
      needsDetails(
        makeTrack({ artist: 'Unknown artist', album: 'Unknown album', year: undefined }),
      ),
    ).toBe(true);
  });

  it('leaves a complete song and a song the listener edited alone', () => {
    const complete = makeTrack({
      title: 'Signal',
      artist: 'Wave Tests',
      album: 'First light',
      artwork: 'data:image/jpeg;base64,x',
      year: 2021,
      genres: ['Ambient'],
      trackNumber: 3,
    });
    expect(needsDetails(complete)).toBe(false);

    expect(needsDetails({ ...complete, trackNumber: undefined })).toBe(true);
    expect(needsDetails({ ...complete, editedAt: Date.now() })).toBe(false);

    expect(needsDetails({ ...complete, source: 'youtube' })).toBe(false);
  });

  it('never sends the word "unknown" to anybody', () => {
    expect(catalogueQuery(makeTrack({ artist: 'Unknown artist', title: 'Says' }))).toBe('Says');
    expect(catalogueQuery(makeTrack({ artist: 'Nils Frahm', title: 'Says' }))).toBe(
      'Nils Frahm Says',
    );
    expect(
      catalogueQuery(
        makeTrack({ artist: 'Nils Frahm', title: '03 - Says (Official Audio) [320kbps]' }),
      ),
    ).toBe('Nils Frahm Says');
  });
});

describe('matching a release to a track', () => {
  const track = makeTrack({
    title: 'Says',
    artist: 'Unknown artist',
    album: 'Unknown album',
    artwork: undefined,
    duration: 214,
  });

  it('accepts the recording with the same running time', () => {
    expect(scoreRelease(track, release)).toBeGreaterThan(0.6);
    expect(bestRelease(track, [release])).toBe(release);
  });

  it('refuses a different act, however similar the title', () => {
    const known = makeTrack({ title: 'Says', artist: 'Nils Frahm', duration: 214 });
    const cover = { ...release, artist: 'The Karaoke Collective' };
    expect(scoreRelease(known, cover)).toBe(0);
    expect(bestRelease(known, [cover])).toBeUndefined();

    expect(scoreRelease(track, { ...release, title: 'Something else entirely' })).toBe(0);
  });

  it('accepts a title the provider decorated', () => {
    const decorated = { ...release, title: 'Says (feat. Somebody) - 2013 Remastered' };
    expect(scoreRelease(track, decorated)).toBeGreaterThan(0.6);
    expect(bestRelease(track, [decorated])).toBe(decorated);
  });

  it('refuses an edition that is minutes off', () => {
    expect(bestRelease(track, [{ ...release, duration: 640 }])).toBeUndefined();
  });

  it('prefers exact-length studio recordings over karaoke or live knockoffs', () => {
    const studio = { ...release, duration: 214 };
    const karaoke = { ...release, title: 'Says (Karaoke Version)', duration: 214 };
    const live = { ...release, title: 'Says (Live at Royal Albert Hall)', duration: 225 };
    expect(bestRelease(track, [karaoke, live, studio])).toBe(studio);
    expect(scoreRelease(track, karaoke)).toBeLessThan(scoreRelease(track, studio));
  });
});

describe('what may be written', () => {
  const bare = makeTrack({
    title: 'Says',
    artist: 'Unknown artist',
    album: 'Unknown album',
    artwork: undefined,
    duration: 214,
  });

  it('fills the gaps and nothing else', () => {
    const { patch, filled } = detailsPatch(bare, release);
    expect(patch).toEqual({
      artist: 'Nils Frahm',
      album: 'Spaces',
      year: 2013,
      genres: ['Electronic'],
    });
    expect(filled).toEqual(['artist', 'album', 'year', 'genre']);

    expect(patch).not.toHaveProperty('duration');
  });

  it('keeps a title the file already carried', () => {
    const { patch } = detailsPatch({ ...bare, title: 'Says' }, release);
    expect(patch).not.toHaveProperty('title');
  });

  it('repairs a title that is really a filename', () => {
    const { patch } = detailsPatch(
      { ...bare, title: 'nils_frahm_-_says', fileName: 'nils_frahm_-_says.mp3' },
      release,
    );
    expect(patch.title).toBe('Says');
  });

  it('repairs a filename even when nothing is known about the album', () => {
    const { patch, filled } = detailsPatch(
      { ...bare, title: 'nils_frahm_-_says', fileName: 'nils_frahm_-_says.mp3' },
      { ...release, album: 'Unknown album' },
    );
    expect(patch.title).toBe('Says');
    expect(filled).toContain('title');
  });

  it('splits the styles a provider lists in one string', () => {
    const { patch } = detailsPatch(bare, { ...release, genre: 'Electronic / Ambient' });
    expect(patch.genres).toEqual(['Electronic', 'Ambient']);
  });

  it('does nothing at all once the listener has edited the song', () => {
    const edited = { ...bare, editedAt: Date.now() };
    expect(detailsPatch(edited, release)).toEqual({ patch: {}, filled: [] });
  });

  it('never writes a blank over a real value', () => {
    const { patch } = detailsPatch(bare, { ...release, album: '', genre: '' });
    expect(patch).not.toHaveProperty('album');
    expect(patch).not.toHaveProperty('genres');
  });
});

describe('the album running order', () => {
  const song = makeTrack({ title: 'Signal', artist: 'Wave Tests', album: 'First light' });

  it('fills a missing position from the release that is this album', () => {
    const { patch, filled } = detailsPatch(song, {
      title: 'Signal',
      artist: 'Wave Tests',
      album: 'First light',
      trackNumber: 4,
    });
    expect(patch.trackNumber).toBe(4);
    expect(filled).toContain('order');
  });

  it("keeps its hands off a position on somebody else's compilation", () => {
    const { patch, filled } = detailsPatch(song, {
      title: 'Signal',
      artist: 'Wave Tests',
      album: 'Late night ambient, volume two',
      trackNumber: 9,
    });
    expect(patch.trackNumber).toBeUndefined();
    expect(filled).not.toContain('order');
  });

  it('never renumbers a song that already knows its place', () => {
    const { patch } = detailsPatch(
      { ...song, trackNumber: 1 },
      { title: 'Signal', artist: 'Wave Tests', album: 'First light', trackNumber: 7 },
    );
    expect(patch.trackNumber).toBeUndefined();
  });

  it('carries a disc number only when the release has more than one', () => {
    expect(
      detailsPatch(song, {
        title: 'Signal',
        artist: 'Wave Tests',
        album: 'First light',
        trackNumber: 2,
        discNumber: 1,
      }).patch.discNumber,
    ).toBeUndefined();
    expect(
      detailsPatch(song, {
        title: 'Signal',
        artist: 'Wave Tests',
        album: 'First light',
        trackNumber: 2,
        discNumber: 2,
      }).patch.discNumber,
    ).toBe(2);
  });
});

it('corrects swapped roles only when the catalogue independently confirms the exact recording', async () => {
  const { confirmedRoleRelease } = await import('./catalogue');
  const track = makeTrack({
    title: 'Nils Frahm',
    artist: 'Says',
    fileName: 'Nils Frahm - Says.mp3',
    duration: 214,
    artwork: 'cover',
    trackNumber: 1,
  });
  expect(needsDetails(track)).toBe(true);
  expect(confirmedRoleRelease(track, [release])).toBe(release);
  expect(detailsPatch(track, release).patch).toMatchObject({ title: 'Says', artist: 'Nils Frahm' });
  expect(confirmedRoleRelease(track, [{ ...release, duration: 400 }])).toBeUndefined();
  expect(confirmedRoleRelease(track, [{ ...release, artist: 'Cover band' }])).toBeUndefined();
  expect(confirmedRoleRelease({ ...track, editedAt: 1 }, [release])).toBeUndefined();
});

it('compares both orientations, respects manual decisions and detects swaps without a filename clue', async () => {
  const { confirmedRoleRelease } = await import('./catalogue');
  const { rolesReviewKey } = await import('./metadata');
  const track = makeTrack({
    title: 'Nils Frahm',
    artist: 'Says',
    fileName: 'unknown.mp3',
    duration: 214,
  });
  expect(confirmedRoleRelease(track, [release])).toBe(release);
  expect(
    confirmedRoleRelease(track, [
      release,
      { ...release, title: track.title, artist: track.artist },
    ]),
  ).toBeUndefined();
  expect(
    confirmedRoleRelease({ ...track, rolesReviewed: rolesReviewKey(track) }, [release]),
  ).toBeUndefined();
});

it('never fills an album with the artist name and can replace an existing mistaken one', () => {
  const track = makeTrack({ artist: 'Example Artist', album: 'Unknown album' });
  const same = { title: track.title, artist: 'Example Artist', album: 'example ARTIST' };
  expect(detailsPatch(track, same).patch.album).toBeUndefined();
  const mistaken = { ...track, album: 'Example Artist' };
  expect(needsDetails(mistaken)).toBe(true);
  expect(detailsPatch(mistaken, { ...same, album: 'A real album' }).patch.album).toBe(
    'A real album',
  );
  expect(
    detailsPatch({ ...mistaken, editedAt: Date.now() }, { ...same, album: 'A real album' }).patch
      .album,
  ).toBeUndefined();
});

it('never treats live and studio releases as the same recording', () => {
  const song = makeTrack({ title: 'A Song', artist: 'Artist', album: 'Album' });
  const studio = { title: 'A Song', artist: 'Artist', album: 'Album' };
  const live = { ...studio, title: 'A Song (Live at Home)' };
  expect(scoreRelease(song, live)).toBe(0);
  expect(scoreRelease({ ...song, title: live.title }, studio)).toBe(0);
});

it('does not mistake a short title for a different longer song by the same artist', () => {
  const song = makeTrack({ title: 'Love', artist: 'Artist', duration: 200 });
  const exact = { title: 'Love (Remastered)', artist: 'Artist', album: 'Album', duration: 200 };
  const different = { ...exact, title: 'Love Again' };
  expect(scoreRelease(song, different)).toBe(0);
  expect(bestRelease(song, [different, exact])).toBe(exact);
});
