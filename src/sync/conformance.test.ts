import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from './protocol';
import { deriveSessionKey, openFrame, sasCode, type LocalIdentity } from './pairing';

/**
 * Cross-platform conformance vector for wave-sync-v2, fixed once so the web,
 * Android and iOS implementations are pinned to the same protocol.
 *
 * Both private keys below are throwaway scalars that exist only for this test.
 * The expected shared secret, safety code, session key and ciphertext were
 * produced once with WebCrypto and are cross-checked by the Android
 * (PairingCryptoTest) and iOS (WaveConformanceTests) suites.
 *
 * Safety code: SHA-256("wave-sync-v2 sas" || ordered(pubA, pubB))[0..2] mod 1e6.
 * Session key: ECDH(P-256, scalarA, pubB) -> HKDF-SHA-256(salt = ordered(pubA || nonceA, pubB || nonceB), info = "wave-sync-v2 aes-gcm").
 */
const SCALAR_A = '51c140993a112b92ac9ea713d835be335ac0ac8fdc02bf8376a3a2b56cd175dc';
const SCALAR_B = '5a245a7b653c36c547de74fc60d97eefa7e47201aa96e36d9d95d273305c7c44';
const PUB_A =
  '04d233196310fbec0353260cb313a78a5aaea3a0141b6902350a9d965824bf5b85f4b8464289f81f486baf0ebe0aff46cc446c2fa79a78fc42452d9dfbe27fb641';
const PUB_B =
  '048177a84dbb11c965f018d4246998f93c22e4a2d805dd594bb99297e2d5a0973e5ef1b39ff7eb8a4c4a4a7dd2dd5c6be158d76a5f264fd639c7d89e0405b9a014';
const NONCE_A = '01010101010101010101010101010101';
const NONCE_B = '02020202020202020202020202020202';
const EXPECTED_SHARED = 'f1ddebf4d7543af4e46e321719342c1af3b390aad9c7ef27bbd6706a03d1fd16';
const EXPECTED_SAS = '349675';
const EXPECTED_SESSION_KEY = 'dfe0096e3384367ac748bb6a8630be8b569e42986e30fd6120cc2cf08c89d0c0';
const IV_HEX = 'a0a1a2a3a4a5a6a7a8a9aaab';
const CIPHERTEXT_BASE64 = 'ROrXp0Bq6TJ/GxTVaGDyqY6CBfyMXeYewzGxiN81Mw==';
const PLAINTEXT = 'hello from wave';
const CONTEXT = 'host:1';

const hexToBytes = (hex: string): Uint8Array => {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++)
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
};

const bytesToBase64Url = (bytes: Uint8Array): string =>
  bytesToBase64(bytes).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');

const importIdentity = async (
  scalarHex: string,
  pubHex: string,
  deviceId: string,
): Promise<LocalIdentity> => {
  const pub = hexToBytes(pubHex);
  const coords = { x: bytesToBase64Url(pub.slice(1, 33)), y: bytesToBase64Url(pub.slice(33, 65)) };
  const publicJwk = { kty: 'EC', crv: 'P-256', ...coords };
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    { ...publicJwk, d: bytesToBase64Url(hexToBytes(scalarHex)) },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    publicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  return { deviceId, keys: { privateKey, publicKey }, publicKey: pub };
};

describe('wave-sync-v2 cross-platform conformance vector', () => {
  it('derives the same raw ECDH secret', async () => {
    const identityA = await importIdentity(SCALAR_A, PUB_A, 'wave-conformance-1');
    const peer = await crypto.subtle.importKey(
      'raw',
      hexToBytes(PUB_B) as unknown as BufferSource,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: peer },
      identityA.keys.privateKey,
      256,
    );
    expect([...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('')).toBe(
      EXPECTED_SHARED,
    );
  });

  it('computes the same safety code', async () => {
    const sas = await sasCode(hexToBytes(PUB_A), hexToBytes(PUB_B));
    expect(sas).toBe(EXPECTED_SAS);
    // Symmetric regardless of which side initiates.
    await expect(sasCode(hexToBytes(PUB_B), hexToBytes(PUB_A))).resolves.toBe(EXPECTED_SAS);
  });

  it('opens the ciphertext produced by the reference vector', async () => {
    const identityA = await importIdentity(SCALAR_A, PUB_A, 'wave-conformance-1');
    const identityB = await importIdentity(SCALAR_B, PUB_B, 'wave-conformance-2');
    const keyA = await deriveSessionKey(
      identityA,
      hexToBytes(PUB_B),
      hexToBytes(NONCE_A),
      hexToBytes(NONCE_B),
    );
    const keyB = await deriveSessionKey(
      identityB,
      hexToBytes(PUB_A),
      hexToBytes(NONCE_B),
      hexToBytes(NONCE_A),
    );
    const frame = { iv: bytesToBase64(hexToBytes(IV_HEX)), data: CIPHERTEXT_BASE64 };
    await expect(openFrame(keyA, frame, CONTEXT)).resolves.toBe(PLAINTEXT);
    await expect(openFrame(keyB, frame, CONTEXT)).resolves.toBe(PLAINTEXT);
    await expect(openFrame(keyA, frame, 'guest:1')).resolves.toBeNull();
    void EXPECTED_SESSION_KEY; // session key material is non-extractable by design; equivalence is proven by the open.
  });

  it('base64 round-trips the vector ciphertext', () => {
    // 15-byte plaintext + 16-byte GCM tag = 31 bytes.
    expect(base64ToBytes(CIPHERTEXT_BASE64)).toHaveLength(31);
    expect(bytesToBase64(base64ToBytes(CIPHERTEXT_BASE64))).toBe(CIPHERTEXT_BASE64);
  });
});
