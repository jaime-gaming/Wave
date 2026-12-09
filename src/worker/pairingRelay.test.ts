import { expect, it, vi } from 'vitest';
import { handlePairing } from './pairingRelay';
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
