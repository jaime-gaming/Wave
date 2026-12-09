import { onlineFeaturesEnabled } from '../ui/network';

const endpoint = `${import.meta.env.BASE_URL}api/pair/`;
const number = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{6}$/u.test(value);
const token = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{48}$/u.test(value);
const signal = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 24_000 &&
  /^wave1\.[dp]\.[A-Za-z0-9_-]+$/u.test(value);

async function post(
  action: string,
  data: unknown,
  abort: AbortSignal,
): Promise<Record<string, unknown>> {
  if (!onlineFeaturesEnabled()) throw new Error('Online features are off in Privacy.');
  const response = await fetch(endpoint + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
    cache: 'no-store',
    signal: abort,
  });
  if (!response.ok) throw new Error('That code is no longer available. Ask for a new one.');
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object' || Array.isArray(result))
    throw new Error('That code is no longer available. Ask for a new one.');
  return result as Record<string, unknown>;
}
export async function createRoom(offer: string, abort: AbortSignal) {
  const result = await post('create', { offer }, abort);
  if (!number(result.code) || !token(result.host)) throw new Error('unavailable');
  return { code: result.code, host: result.host };
}
export async function joinRoom(code: string, abort: AbortSignal) {
  const result = await post('join', { code }, abort);
  if (!signal(result.offer) || !token(result.guest)) throw new Error('unavailable');
  return { offer: result.offer, guest: result.guest };
}
export async function answerRoom(code: string, guest: string, answer: string, abort: AbortSignal) {
  await post('answer', { code, guest, answer }, abort);
}
export async function pollRoom(
  code: string,
  host: string,
  abort: AbortSignal,
): Promise<string | null> {
  const result = await post('poll', { code, host }, abort);
  if (result.waiting === true) return null;
  if (!signal(result.answer)) throw new Error('unavailable');
  return result.answer;
}
export async function cancelRoom(code: string, host: string) {
  if (!onlineFeaturesEnabled()) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    await post('cancel', { code, host }, controller.signal);
  } catch {
  } finally {
    clearTimeout(timeout);
  }
}
export function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'));
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
