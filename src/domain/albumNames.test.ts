import { expect, it } from 'vitest';
it('separates the single suffix only for display', async () => {
  const { albumDisplay } = await import('./albumNames');
  expect(albumDisplay('My Song - Single')).toEqual({ name: 'My Song', single: true });
  expect(albumDisplay('My Song (Single)')).toEqual({ name: 'My Song', single: true });
  expect(albumDisplay('Single')).toEqual({ name: 'Single', single: false });
});
