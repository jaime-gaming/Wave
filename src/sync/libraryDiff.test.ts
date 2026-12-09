import { expect, it } from 'vitest';
import { planLibrarySync, type LibraryRevision } from './libraryDiff';

const hash = (char: string) => char.repeat(64);
const song: LibraryRevision = { id: 'song', metadataHash: hash('a'), fileHash: hash('b') };
it('plans full metadata and audio only for a new entry', () => {
  expect(planLibrarySync([], [song], [])).toEqual([
    { id: 'song', action: 'send', metadata: true, file: true },
  ]);
  expect(planLibrarySync([], [], [song])).toEqual([
    { id: 'song', action: 'receive', metadata: true, file: true },
  ]);
});
it('sends a one-sided change and identifies concurrent edits', () => {
  const edited = { ...song, metadataHash: hash('c') };
  expect(planLibrarySync([song], [edited], [song])).toEqual([
    { id: 'song', action: 'send', metadata: true, file: false },
  ]);
  expect(planLibrarySync([song], [edited], [{ ...song, fileHash: hash('d') }])).toEqual([
    { id: 'song', action: 'conflict' },
  ]);
});
it('does not infer deletion from missing or file-less records', () => {
  expect(planLibrarySync([song], [], [song])).toEqual([{ id: 'song', action: 'conflict' }]);
  expect(planLibrarySync([song], [{ ...song, fileHash: null }], [song])).toEqual([
    { id: 'song', action: 'conflict' },
  ]);
});
it('rejects duplicates and invalid hashes rather than planning ambiguous transfers', () => {
  expect(() => planLibrarySync([], [song, song], [])).toThrow();
  expect(() => planLibrarySync([], [{ ...song, fileHash: 'bad' }], [])).toThrow();
});
