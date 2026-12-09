import { expect, it } from 'vitest';
import { formatQueueDuration } from './queueDuration';

it('uses hours and minutes once a queue reaches an hour', () => {
  expect(formatQueueDuration(3599)).toBe('59:59');
  expect(formatQueueDuration(3600)).toBe('1 h 0 min');
  expect(formatQueueDuration(7475)).toBe('2 h 4 min');
  expect(formatQueueDuration(NaN)).toBe('0:00');
});
