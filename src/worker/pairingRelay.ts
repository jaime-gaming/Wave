/** Temporary signaling only. No library entries or audio pass through this service. */
interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(time: number): Promise<void>;
}
interface State {
  storage: Storage;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}
interface Stub {
  fetch(request: Request): Promise<Response>;
}
export interface Namespace {
  idFromName(name: string): unknown;
  get(id: unknown): Stub;
}
export interface PairEnvironment {
  PAIR_ROOMS?: Namespace;
  PAIR_LIMITS?: Namespace;
  /** Shared secret for the coturn "TURN REST API" (use-auth-secret). */
  TURN_SECRET?: string;
  /** Public host name of the TURN relay (e.g. turn.example.com). */
  TURN_HOST?: string;
  /** UDP/TCP port for plain TURN (default 3478). */
  TURN_PORT?: string;
  /** TLS port for TURN over TLS (default 5349). */
  TURN_TLS_PORT?: string;
  /** Seconds each credential is valid (default 1800, clamped to [60, 86400]). */
  TURN_TTL?: string;
  /** Cloudflare Realtime TURN: Key ID of the TURN App (dashboard → Calls → TURN). */
  TURN_KEY_ID?: string;
  /** Cloudflare Realtime TURN: API token with permission to edit TURN credentials. */
  TURN_API_TOKEN?: string;
  /** Best-effort mint limit per IP and minute on the /turn route (default 60). */
  TURN_RATE_PER_MIN?: string;
}

const TTL = 120_000;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
const randomToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const validToken = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{48}$/u.test(x);
const validCode = (x: unknown): x is string => typeof x === 'string' && /^\d{6}$/u.test(x);
const validSignal = (x: unknown): x is string =>
  typeof x === 'string' && x.length <= 24_000 && /^wave1\.[dp]\.[A-Za-z0-9_-]+$/u.test(x);
type Room = { until: number; host: string; offer: string; guest?: string; answer?: string };

export class PairingRoom {
  constructor(private state: State) {}
  async alarm() {
    await this.state.storage.deleteAll();
  }
  fetch(request: Request) {
    return this.state.blockConcurrencyWhile(async () => {
      const data = (await request.json()) as Record<string, unknown>;
      const action = new URL(request.url).pathname;
      let room = await this.state.storage.get<Room>('room');
      if (room && room.until <= Date.now()) {
        await this.state.storage.deleteAll();
        room = undefined;
      }
      if (action === '/create') {
        if (room) return json({ error: 'occupied' }, 409);
        if (!validSignal(data.offer) || !validToken(data.host))
          return json({ error: 'invalid' }, 400);
        room = { until: Date.now() + TTL, host: data.host, offer: data.offer };
        await this.state.storage.put('room', room);
        await this.state.storage.setAlarm(room.until);
        return json({ ok: true });
      }
      if (!room) return json({ error: 'expired' }, 404);
      if (action === '/join') {
        if (room.guest) return json({ error: 'used' }, 409);
        room.guest = randomToken();
        await this.state.storage.put('room', room);
        return json({ offer: room.offer, guest: room.guest });
      }
      if (action === '/answer') {
        if (
          !validToken(data.guest) ||
          data.guest !== room.guest ||
          !validSignal(data.answer) ||
          room.answer
        )
          return json({ error: 'invalid' }, 403);
        room.answer = data.answer;
        await this.state.storage.put('room', room);
        return json({ ok: true });
      }
      if (action === '/poll') {
        if (!validToken(data.host) || data.host !== room.host)
          return json({ error: 'invalid' }, 403);
        if (!room.answer) return json({ waiting: true });
        const answer = room.answer;
        await this.state.storage.deleteAll();
        return json({ answer });
      }
      if (action === '/cancel') {
        if (!validToken(data.host) || data.host !== room.host)
          return json({ error: 'invalid' }, 403);
        await this.state.storage.deleteAll();
        return json({ ok: true });
      }
      return json({ error: 'invalid' }, 404);
    });
  }
}

export class PairingRateLimit {
  constructor(private state: State) {}
  async alarm() {
    await this.state.storage.deleteAll();
  }
  fetch(request: Request) {
    const limit = new URL(request.url).pathname === '/lookup' ? 20 : 200;
    return this.state.blockConcurrencyWhile(async () => {
      const now = Date.now();
      let entry = await this.state.storage.get<{ until: number; count: number }>('rate');
      if (!entry || entry.until <= now) entry = { until: now + 60_000, count: 0 };
      entry.count++;
      await this.state.storage.put('rate', entry);
      await this.state.storage.setAlarm(entry.until);
      return json({ allowed: entry.count <= limit });
    });
  }
}

const base64 = (bytes: Uint8Array) => {
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return btoa(out);
};
// Best-effort per-isolate limiter for the TURN mint: the route is unauthenticated
// by design (it needs no Durable Objects), so a noisy isolate keeps a fixed window
// per source IP. It is not a hard guarantee across isolates; it exists so one
// misbehaving client cannot burn the Cloudflare TURN API quota.
const mintHits = new Map<string, { window: number; count: number }>();
const mintRateLimited = (ip: string, perMinute: number) => {
  const now = Math.floor(Date.now() / 60_000);
  if (mintHits.size > 10_000) mintHits.clear();
  const hit = mintHits.get(ip);
  if (!hit || hit.window !== now) {
    mintHits.set(ip, { window: now, count: 1 });
    return false;
  }
  hit.count += 1;
  return hit.count > perMinute;
};

const turnUrlPattern =
  /^turns?:[a-z0-9][a-z0-9.-]{0,252}[a-z0-9](:([0-9]{1,5}))?(\?transport=(udp|tcp))?$/iu;
const turnUsernamePattern = /^[!-~]{1,384}$/u;
const turnCredentialPattern = /^[!-~]{1,1024}$/u;
const STUN_URL = /^stuns?:/iu;

const cloudflareTurnConfig = (env: PairEnvironment) => {
  const keyId = env.TURN_KEY_ID,
    token = env.TURN_API_TOKEN;
  if (!keyId || !token) return undefined;
  if (!/^[A-Za-z0-9_-]{1,128}$/u.test(keyId)) return undefined;
  if (token.length < 8 || token.length > 512 || !/^[!-~]+$/u.test(token)) return undefined;
  const ttl = Math.min(Math.max(Number(env.TURN_TTL ?? 1800) || 1800, 60), 86400);
  return { keyId, token, ttl };
};

// Cloudflare Realtime TURN returns the ICE servers for one credential set; the
// shape has shifted between { iceServers: { urls, ... } } and { iceServers: [...] },
// and the urls array may carry STUN entries. The apps always add their own STUN
// defaults, so only the turn/turns urls are forwarded to them.
const normalizeIceServers = (payload: unknown) => {
  if (!payload || typeof payload !== 'object') return null;
  const raw = (payload as Record<string, unknown>).iceServers;
  const entries = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter(
    (entry) => entry && typeof entry === 'object',
  ) as Record<string, unknown>[];
  for (const entry of entries) {
    const listed = entry.urls;
    const urls = (
      Array.isArray(listed) ? listed : typeof listed === 'string' ? [listed] : []
    ) as unknown[];
    const turnUrls: string[] = [];
    for (const url of urls) {
      if (typeof url !== 'string') continue;
      if (STUN_URL.test(url)) continue;
      const match = turnUrlPattern.exec(url);
      if (!match) continue;
      if (match[2] !== undefined) {
        const port = Number(match[2]);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
      }
      turnUrls.push(url);
    }
    if (turnUrls.length === 0 || turnUrls.length > 8) continue;
    if (typeof entry.username !== 'string' || !turnUsernamePattern.test(entry.username)) continue;
    if (typeof entry.credential !== 'string' || !turnCredentialPattern.test(entry.credential))
      continue;
    return { urls: turnUrls, username: entry.username, credential: entry.credential };
  }
  return null;
};

const turnConfig = (env: PairEnvironment) => {
  const secret = env.TURN_SECRET,
    host = env.TURN_HOST;
  if (!secret || !host) return undefined;
  const port = Math.min(Math.max(Number(env.TURN_PORT ?? 3478) || 3478, 1), 65535);
  const tlsPort = Math.min(Math.max(Number(env.TURN_TLS_PORT ?? 5349) || 5349, 1), 65535);
  // The host is public configuration, not a secret; keep it to a bare host name.
  if (!/^[a-z0-9][a-z0-9.-]{0,252}[a-z0-9]$/iu.test(host)) return undefined;
  if (/[/:@]/u.test(host)) return undefined;
  const ttl = Math.min(Math.max(Number(env.TURN_TTL ?? 1800) || 1800, 60), 86400);
  const urls = [
    `turn:${host}:${port}?transport=udp`,
    `turn:${host}:${port}?transport=tcp`,
    `turns:${host}:${tlsPort}?transport=tcp`,
  ];
  return { secret, urls, ttl };
};
export async function mintTurnCredentials(env: PairEnvironment) {
  const config = turnConfig(env);
  if (config) return mintCoturnGrant(config);
  const cf = cloudflareTurnConfig(env);
  if (!cf) return { configured: false as const };
  let response: Response;
  try {
    response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(cf.keyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${cf.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ ttl: cf.ttl }),
        signal: AbortSignal.timeout(4000),
      },
    );
  } catch {
    return { configured: true as const, error: 'upstream' as const };
  }
  if (!response.ok) return { configured: true as const, error: 'upstream' as const };
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { configured: true as const, error: 'upstream' as const };
  }
  const grant = normalizeIceServers(payload);
  if (!grant) return { configured: true as const, error: 'upstream' as const };
  return { configured: true as const, ...grant, ttl: cf.ttl };
}

async function mintCoturnGrant(config: NonNullable<ReturnType<typeof turnConfig>>) {
  const expires = Math.floor(Date.now() / 1000) + config.ttl;
  const username = `${expires}:wave`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(config.secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(username));
  return {
    configured: true as const,
    urls: config.urls,
    username,
    credential: base64(new Uint8Array(signature)),
    ttl: config.ttl,
  };
}

export async function handlePairing(request: Request, env: PairEnvironment): Promise<Response> {
  // TURN credentials are compute-only; they are served before the room machinery
  // so a missing Durable Object namespace never breaks linking across networks.
  if (new URL(request.url).pathname.split('/').pop() === 'turn') {
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    const perMinute = Math.min(Math.max(Number(env.TURN_RATE_PER_MIN ?? 60) || 60, 1), 600);
    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
    if (mintRateLimited(ip, perMinute)) return json({ error: 'rate' }, 429);
    const minted = await mintTurnCredentials(env);
    if ('error' in minted) return json({ error: minted.error }, 502);
    return json(minted);
  }
  const rooms = env.PAIR_ROOMS,
    limits = env.PAIR_LIMITS;
  if (!rooms || !limits) return json({ error: 'unavailable' }, 503);
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return json({ error: 'type' }, 415);
  if (Number(request.headers.get('content-length') || 0) > 30_000)
    return json({ error: 'large' }, 413);
  let data: Record<string, unknown>;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'invalid' }, 400);
    const decoder = new TextDecoder();
    let body = '',
      length = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.byteLength;
        if (length > 30_000) return json({ error: 'large' }, 413);
        body += decoder.decode(part.value, { stream: true });
      }
      body += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
    }
    data = JSON.parse(body);
    if (!data || typeof data !== 'object' || Array.isArray(data))
      return json({ error: 'invalid' }, 400);
  } catch {
    return json({ error: 'invalid' }, 400);
  }
  const action = new URL(request.url).pathname.split('/').pop();
  if (!['create', 'join', 'answer', 'poll', 'cancel', 'turn'].includes(action ?? ''))
    return json({ error: 'invalid' }, 404);
  const address = request.headers.get('cf-connecting-ip') || 'local';
  const group = action === 'create' || action === 'join' ? 'lookup' : 'exchange';
  const limiter = limits.get(limits.idFromName(`${group}:${address}`));
  const result = await limiter.fetch(new Request(`https://internal/${group}`));
  if (!((await result.json()) as { allowed: boolean }).allowed) return json({ error: 'rate' }, 429);
  if (action === 'create') {
    if (!validSignal(data.offer)) return json({ error: 'invalid' }, 400);
    const host = randomToken();
    // Rejection sampling avoids bias while picking one of a million codes.
    for (let attempt = 0; attempt < 8; attempt++) {
      let value: number;
      do {
        value = crypto.getRandomValues(new Uint32Array(1))[0];
      } while (value >= 4_294_000_000);
      const code = String(value % 1_000_000).padStart(6, '0');
      const response = await rooms.get(rooms.idFromName(code)).fetch(
        new Request('https://internal/create', {
          method: 'POST',
          body: JSON.stringify({ host, offer: data.offer }),
        }),
      );
      if (response.ok) return json({ code, host });
      if (response.status !== 409) return json({ error: 'unavailable' }, 503);
    }
    return json({ error: 'unavailable' }, 503);
  }
  if (!validCode(data.code)) return json({ error: 'invalid' }, 400);
  return rooms
    .get(rooms.idFromName(data.code))
    .fetch(
      new Request(`https://internal/${action}`, { method: 'POST', body: JSON.stringify(data) }),
    );
}
