import type { Transport } from './transport';

// In-memory wire: two transports connected back to back. Messages are
// buffered per side until the peer registers a handler, which mirrors the
// real transport buffering sends until the channel is open. Delivery is
// asynchronous so a receive handler never sees a message before the
// surrounding synchronous setup has finished (e.g. session creation).
export function memoryPair() {
  const handlers: { host?: (payload: string) => void; guest?: (payload: string) => void } = {};
  const pending: { host: string[]; guest: string[] } = { host: [], guest: [] };
  const deliver = (side: 'host' | 'guest') => {
    const queue = pending[side];
    const handler = handlers[side];
    if (!handler) return;
    while (queue.length) handler(queue.shift()!);
  };
  const make = (side: 'host' | 'guest'): Transport => ({
    state: 'open',
    localCode: () => Promise.resolve(side === 'host' ? 'offer-code' : 'answer-code'),
    acceptCode: () => Promise.resolve(side === 'host' ? 'answer-code' : 'offer-code'),
    send: (payload: string) =>
      new Promise<void>((resolve) => {
        const other = side === 'host' ? 'guest' : 'host';
        pending[other].push(payload);
        setTimeout(() => {
          deliver(other);
          resolve();
        }, 0);
      }),
    receive: (handler) => {
      handlers[side] = handler;
      setTimeout(() => deliver(side), 0);
    },
    onState: () => undefined,
    close: () => undefined,
  });
  return { host: make('host'), guest: make('guest') };
}

export const settle = async () => {
  for (let i = 0; i < 40; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
};
