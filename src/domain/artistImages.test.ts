import { expect, it } from 'vitest';
import {
  descriptionLooksLikeArtist,
  pageTitleMatchesArtist,
  wikiLanguages,
  wikipediaSummaryImage,
} from './artistImages';

const summary = (overrides: Record<string, unknown> = {}) => ({
  type: 'standard',
  title: 'Shakira',
  description: 'Colombian singer-songwriter',
  thumbnail: {
    source:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/Shakira.jpg/640px-Shakira.jpg',
  },
  ...overrides,
});

it('accepts a genuine artist page on Wikimedia', () => {
  expect(wikipediaSummaryImage(summary(), 'Shakira')).toEqual({
    artist: 'Shakira',
    title: 'Shakira',
    imageUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/Shakira.jpg/640px-Shakira.jpg',
    provider: 'Wikipedia',
  });
});

it('rejects disambiguation pages and non-artist pages', () => {
  expect(wikipediaSummaryImage(summary({ type: 'disambiguation' }), 'Shakira')).toBeNull();
  expect(
    wikipediaSummaryImage(
      summary({ description: 'city in Masovian Voivodeship, Poland' }),
      'Warsaw',
    ),
  ).toBeNull();
  expect(wikipediaSummaryImage(summary({ description: '' }), 'Shakira')).toBeNull();
});

it('rejects pages whose title is not the artist', () => {
  expect(wikipediaSummaryImage(summary({ title: 'Shakira (singer)' }), 'Shakira')).not.toBeNull();
  expect(wikipediaSummaryImage(summary({ title: 'Juanes' }), 'Shakira')).toBeNull();
});

it('rejects pictures that are not served by Wikimedia', () => {
  expect(
    wikipediaSummaryImage(
      summary({ thumbnail: { source: 'https://example.com/shakira.jpg' } }),
      'Shakira',
    ),
  ).toBeNull();
  expect(
    wikipediaSummaryImage(
      summary({ thumbnail: { source: 'http://upload.wikimedia.org/wikipedia/commons/a.jpg' } }),
      'Shakira',
    ),
  ).toBeNull();
});

it('recognises artists by description in English and Spanish', () => {
  expect(descriptionLooksLikeArtist('American rock band')).toBe(true);
  expect(descriptionLooksLikeArtist('cantante española')).toBe(true);
  expect(descriptionLooksLikeArtist('grupo musical chileno')).toBe(true);
  expect(descriptionLooksLikeArtist('city in Poland')).toBe(false);
});

it('matches page titles with parenthetical disambiguators', () => {
  expect(pageTitleMatchesArtist('Queen (band)', 'Queen')).toBe(true);
  expect(pageTitleMatchesArtist('Rosalía', 'Rosalia')).toBe(true);
  expect(pageTitleMatchesArtist('Bad Bunny', 'Shakira')).toBe(false);
});

it('tries the local wiki first', () => {
  expect(wikiLanguages('es-ES')).toEqual(['es', 'en']);
  expect(wikiLanguages('en-US')).toEqual(['en', 'es']);
  expect(wikiLanguages(undefined)).toEqual(['en', 'es']);
});
