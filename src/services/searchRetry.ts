/** Respect a music service's request to slow down. Other failures get the normal short pause. */
export function searchRetryDelay(response: Response, now = Date.now()): number | undefined {
  if (response.status !== 429 && response.status !== 503) return undefined;
  const value = response.headers.get('Retry-After')?.trim();
  if (!value) return 60_000;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0)
    return Math.min(2_147_483_647, Math.max(1000, seconds * 1000));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.min(2_147_483_647, Math.max(1000, date - now)) : 60_000;
}
