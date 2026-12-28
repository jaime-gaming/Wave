import { expect, it, vi } from 'vitest';
import { handlePairing, mintTurnCredentials } from './pairingRelay';
import { localPairing } from './pairingLocal';

const offer = 'wave1.p.b2ZmZXI';
const answer = 'wave1.p.YW5zd2Vy';
async function call(
  action: string,
  body: unknown,
  ip = 'relay-test-1',
  origin = 'https://wave.test',
) {
  return handlePairing(
    new Request(`https://wave.test/api/pair/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, 'cf-connecting-ip': ip },
      body: JSON.stringify(body),
    }),
    localPairing,
  );
}
it('exchanges one response only, with separate unguessable tokens', async () => {
  const created = (await (await call('create', { offer })).json()) as {
    code: string;
    host: string;
  };
  expect(created.code).toMatch(/^\d{6}$/u);
  expect(created.host).toMatch(/^[0-9a-f]{48}$/u);
  expect((await call('poll', { code: created.code, host: '0'.repeat(48) })).status).toBe(403);
  expect(
    (await (await call('poll', { code: created.code, host: created.host })).json()).waiting,
  ).toBe(true);
  const joined = (await (await call('join', { code: created.code })).json()) as {
    offer: string;
    guest: string;
  };
  expect(joined.offer).toBe(offer);
  expect(joined.guest).not.toBe(created.host);
  expect((await call('join', { code: created.code })).status).toBe(409);
  expect((await call('answer', { code: created.code, guest: '0'.repeat(48), answer })).status).toBe(
    403,
  );
  expect((await call('answer', { code: created.code, guest: joined.guest, answer })).status).toBe(
    200,
  );
  expect(
    (await (await call('poll', { code: created.code, host: created.host })).json()).answer,
  ).toBe(answer);
  expect((await call('join', { code: created.code })).status).toBe(404);
});
it('cancels securely and rejects malformed, cross-origin and excessive requests', async () => {
  const created = (await (await call('create', { offer }, 'relay-test-2')).json()) as {
    code: string;
    host: string;
  };
  expect(
    (await call('cancel', { code: created.code, host: '0'.repeat(48) }, 'relay-test-2')).status,
  ).toBe(403);
  expect((await call('cancel', created, 'relay-test-2')).status).toBe(200);
  expect((await call('join', { code: created.code }, 'relay-test-2')).status).toBe(404);
  expect(
    (await call('join', { code: '12345' }, 'relay-test-2', 'https://elsewhere.test')).status,
  ).toBe(403);
  expect((await call('create', { offer: 'x'.repeat(30001) }, 'relay-test-2')).status).toBe(413);
  for (let i = 0; i < 20; i++) await call('join', { code: '000000' }, 'relay-rate-test');
  expect((await call('join', { code: '000000' }, 'relay-rate-test')).status).toBe(429);
});

it('expires a code and allows only one simultaneous claim', async () => {
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    const created = (await (await call('create', { offer }, 'relay-race')).json()) as {
      code: string;
      host: string;
    };
    const claims = await Promise.all([
      call('join', { code: created.code }, 'relay-race'),
      call('join', { code: created.code }, 'relay-race'),
    ]);
    expect(claims.map((r) => r.status).sort()).toEqual([200, 409]);
    clock.mockReturnValue(now + 120_001);
    expect(
      (await call('poll', { code: created.code, host: created.host }, 'relay-race')).status,
    ).toBe(404);
  } finally {
    clock.mockRestore();
  }
});

it('serves ephemeral TURN credentials only when configured, and they verify', async () => {
  // No TURN secrets configured: the endpoint still answers, clients fall back to STUN.
  const open = await handlePairing(
    new Request('https://wave.test/api/pair/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://wave.test' },
      body: '{}',
    }),
    localPairing,
  );
  expect(open.status).toBe(200);
  expect(await open.json()).toEqual({ configured: false });

  const env = {
    ...localPairing,
    TURN_SECRET: 'test-secret-0123456789abcdef',
    TURN_HOST: 'turn.test',
  };
  const configured = await handlePairing(
    new Request('https://wave.test/api/pair/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://wave.test' },
      body: '{}',
    }),
    env,
  );
  expect(configured.status).toBe(200);
  const grant = (await configured.json()) as {
    configured: boolean;
    urls: string[];
    username: string;
    credential: string;
    ttl: number;
  };
  expect(grant.configured).toBe(true);
  expect(grant.urls).toEqual([
    'turn:turn.test:3478?transport=udp',
    'turn:turn.test:3478?transport=tcp',
    'turns:turn.test:5349?transport=tcp',
  ]);
  expect(grant.ttl).toBe(1800);
  expect(grant.username).toMatch(/^\d{10}:wave$/u);
  // The credential is the coturn REST API convention: base64(HMAC-SHA1(secret, username)).
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode('test-secret-0123456789abcdef'),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(grant.username));
  const expected = btoa(String.fromCharCode(...new Uint8Array(signature)));
  expect(grant.credential).toBe(expected);

  // A host with a path or scheme is rejected, and TTL is clamped.
  const weird = await mintTurnCredentials({
    ...localPairing,
    TURN_SECRET: 's',
    TURN_HOST: 'turn.test/evil',
    TURN_TTL: '5',
  });
  expect(weird).toEqual({ configured: false });
  const clamped = await mintTurnCredentials({
    ...localPairing,
    TURN_SECRET: 's',
    TURN_HOST: 'turn.test',
    TURN_TTL: '5',
  });
  expect(clamped).toMatchObject({ configured: true, ttl: 60 });

  // Cross-origin callers are refused.
  const foreign = await handlePairing(
    new Request('https://wave.test/api/pair/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://elsewhere.test' },
      body: '{}',
    }),
    env,
  );
  expect(foreign.status).toBe(403);
});

it('mints via Cloudflare Realtime TURN when the Cloudflare secrets are set, coturn wins when both are', async () => {
  const cfEnv = {
    ...localPairing,
    TURN_KEY_ID: 'key-abc123',
    TURN_API_TOKEN: 'cf-token-0123456789',
  };
  const upstream = {
    iceServers: {
      urls: [
        'stun:stun.cloudflare.com:3478',
        'turn:turn.cloudflare.com:3478?transport=udp',
        'turn:turn.cloudflare.com:3478?transport=tcp',
        'turns:turn.cloudflare.com:443?transport=tcp',
      ],
      username: 'opaque-token-abc123',
      credential: 'opaque-credential-def456',
    },
  };
  const asked: { url: string; init?: RequestInit }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    asked.push({ url: String(input), init });
    return new Response(JSON.stringify(upstream), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const minted = await handlePairing(
      new Request('https://wave.test/api/pair/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://wave.test' },
        body: '{}',
      }),
      cfEnv,
    );
    expect(minted.status).toBe(200);
    const grant = (await minted.json()) as {
      configured: boolean;
      urls: string[];
      username: string;
      credential: string;
      ttl: number;
    };
    expect(grant.configured).toBe(true);
    // The STUN entry is dropped; only turn/turns urls reach the clients.
    expect(grant.urls).toEqual([
      'turn:turn.cloudflare.com:3478?transport=udp',
      'turn:turn.cloudflare.com:3478?transport=tcp',
      'turns:turn.cloudflare.com:443?transport=tcp',
    ]);
    expect(grant.username).toBe('opaque-token-abc123');
    expect(grant.credential).toBe('opaque-credential-def456');
    expect(grant.ttl).toBe(1800);
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe(
      'https://rtc.live.cloudflare.com/v1/turn/keys/key-abc123/credentials/generate-ice-servers',
    );
    expect((asked[0].init?.headers as Record<string, string>).authorization).toBe(
      'Bearer cf-token-0123456789',
    );
    expect(JSON.parse(String(asked[0].init?.body))).toEqual({ ttl: 1800 });

    // The requested TTL is clamped to [60, 86400].
    const low = (await mintTurnCredentials({ ...cfEnv, TURN_TTL: '1' })) as { ttl: number };
    expect(low.ttl).toBe(60);

    // The array form of the response is accepted too.
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ iceServers: [upstream.iceServers] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const arrayGrant = await mintTurnCredentials(cfEnv);
    expect(arrayGrant).toMatchObject({ configured: true, username: 'opaque-token-abc123' });

    // coturn is preferred when both are configured: Cloudflare is never called.
    fetchMock.mockClear();
    const both = await mintTurnCredentials({
      ...cfEnv,
      TURN_SECRET: 'test-secret-0123456789abcdef',
      TURN_HOST: 'turn.test',
    });
    expect(both).toMatchObject({
      configured: true,
      username: expect.stringMatching(/^\d{10}:wave$/u),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('reports upstream failures as 502 and honours the mint rate limit', async () => {
  const cfEnv = {
    ...localPairing,
    TURN_KEY_ID: 'key-abc123',
    TURN_API_TOKEN: 'cf-token-0123456789',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('nope', { status: 500 })),
  );
  try {
    const failed = await handlePairing(
      new Request('https://wave.test/api/pair/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://wave.test' },
        body: '{}',
      }),
      cfEnv,
    );
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'upstream' });

    // The upstream payload must be usable, not just HTTP 200.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ iceServers: { urls: ['https://evil.test/x'] } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    const garbage = await handlePairing(
      new Request('https://wave.test/api/pair/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://wave.test' },
        body: '{}',
      }),
      cfEnv,
    );
    expect(garbage.status).toBe(502);
  } finally {
    vi.unstubAllGlobals();
  }

  // The /turn route is rate limited per IP (best effort), 60/min by default; override to 2.
  const limited = { ...localPairing, TURN_RATE_PER_MIN: '2' };
  const mint = () =>
    handlePairing(
      new Request('https://wave.test/api/pair/turn', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://wave.test',
          'cf-connecting-ip': 'rate-limited-ip',
        },
        body: '{}',
      }),
      limited,
    );
  expect((await mint()).status).toBe(200);
  expect((await mint()).status).toBe(200);
  expect((await mint()).status).toBe(429);
});
