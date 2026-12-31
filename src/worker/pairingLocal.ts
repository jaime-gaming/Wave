import { PairingRoom, PairingRateLimit, type Namespace } from './pairingRelay';

/** Isolated in-process equivalent for Vite development and browser tests, never production. */
function localNamespace(Ctor: typeof PairingRoom | typeof PairingRateLimit): Namespace {
  const objects = new Map<
    string,
    { fetch(request: Request): Promise<Response>; alarm(): Promise<void> }
  >();
  return {
    idFromName: (name) => name,
    get(id) {
      const name = String(id);
      let object = objects.get(name);
      if (!object) {
        const values = new Map<string, unknown>();
        let queue: Promise<unknown> = Promise.resolve();
        let alarm: ReturnType<typeof setTimeout> | undefined;
        const state = {
          storage: {
            async get<T>(key: string) {
              return values.get(key) as T | undefined;
            },
            async put<T>(key: string, value: T) {
              values.set(key, structuredClone(value));
            },
            async deleteAll() {
              values.clear();
            },
            async setAlarm(time: number) {
              clearTimeout(alarm);
              alarm = setTimeout(
                () => {
                  void object?.alarm().then(() => {
                    if (objects.get(name) === object) objects.delete(name);
                  });
                },
                Math.max(0, time - Date.now()),
              );
              alarm.unref?.();
            },
          },
          blockConcurrencyWhile<T>(fn: () => Promise<T>) {
            const result = queue.then(fn);
            queue = result.catch(() => undefined);
            return result;
          },
        };
        const instance = new Ctor(state);
        object = instance;
        objects.set(name, instance);
      }
      return object;
    },
  };
}
export const localPairing = {
  PAIR_ROOMS: localNamespace(PairingRoom),
  PAIR_LIMITS: localNamespace(PairingRateLimit),
};
