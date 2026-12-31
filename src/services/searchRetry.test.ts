import { expect, it } from 'vitest';
import { searchRetryDelay } from './searchRetry';

it('uses the service request when it asks Wave to slow down', () => {
  const now = Date.now();
  expect(
    searchRetryDelay(new Response('', { status: 429, headers: { 'Retry-After': '120' } }), now),
  ).toBe(120_000);
  expect(searchRetryDelay(new Response('', { status: 503 }), now)).toBe(60_000);
  expect(searchRetryDelay(new Response('', { status: 500 }), now)).toBeUndefined();
});
