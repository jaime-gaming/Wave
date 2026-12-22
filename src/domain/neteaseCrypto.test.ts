import { createCipheriv, createDecipheriv } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  aesCbcEncryptBase64,
  modPow,
  NETEASE_IV,
  NETEASE_MODULUS_HEX,
  NETEASE_PRESET_KEY,
  rsaEncrypt,
  weapiParams,
} from './neteaseCrypto';

const presetEncryptWithNode = (text: string) => {
  const cipher = createCipheriv(
    'aes-128-cbc',
    Buffer.from(NETEASE_PRESET_KEY),
    Buffer.from(NETEASE_IV),
  );
  return Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]).toString('base64');
};

it('matches Node’s independent AES-128-CBC implementation', async () => {
  const text = JSON.stringify({ s: 'Queen Bohemian Rhapsody', type: 1, limit: 8 });
  expect(await aesCbcEncryptBase64(text, NETEASE_PRESET_KEY)).toBe(presetEncryptWithNode(text));
});

it('computes modular exponentiation correctly', () => {
  expect(modPow(2n, 10n, 1000n)).toBe(1024n % 1000n);
  expect(modPow(4n, 13n, 497n)).toBe(445n);
  expect(modPow(123n, 0n, 77n)).toBe(1n);
  // A naive repeated-multiplication reference for small numbers.
  const reference = (base: bigint, exp: bigint, mod: bigint) => {
    let result = 1n;
    for (let i = 0n; i < exp; i++) result = (result * base) % mod;
    return result;
  };
  for (const [b, e, m] of [
    [7n, 21n, 143n],
    [987654321n, 13n, 2147483647n],
  ] as const) {
    expect(modPow(b, e, m)).toBe(reference(b, e, m));
  }
});

it('produces a raw-RSA key within the modulus', () => {
  const encSecKey = rsaEncrypt('0123456789abcdef');
  expect(encSecKey).toMatch(/^[0-9a-f]{256}$/u);
  expect(BigInt(`0x${encSecKey}`)).toBeLessThan(BigInt(`0x${NETEASE_MODULUS_HEX}`));
  expect(rsaEncrypt('0123456789abcdef')).toBe(encSecKey);
});

it('round-trips the full weapi encryption with the injected random key', async () => {
  const randomKey = 'abcdef0123456789';
  const json = JSON.stringify({ s: 'test song', type: 1, limit: 8, offset: 0, total: true });
  const { params, encSecKey } = await weapiParams(json, randomKey);
  expect(encSecKey).toMatch(/^[0-9a-f]{256}$/u);
  // Decrypt params with the random key, then with the preset key.
  const decrypt = (input: string, key: string) => {
    const decipher = createDecipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(NETEASE_IV));
    return Buffer.concat([
      decipher.update(Buffer.from(input, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  };
  const presetLayer = decrypt(params, randomKey);
  expect(decrypt(presetLayer, NETEASE_PRESET_KEY)).toBe(json);
});

it('randomizes params across calls', async () => {
  const json = JSON.stringify({ s: 'same' });
  const a = await weapiParams(json);
  const b = await weapiParams(json);
  expect(a.params).not.toBe(b.params);
  expect(a.encSecKey).not.toBe(b.encSecKey);
});
