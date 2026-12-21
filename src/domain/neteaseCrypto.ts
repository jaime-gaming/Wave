/**
 * NetEase's web search stopped answering in plain JSON; the current `weapi`
 * flow AES-encrypts the payload twice and wraps a random key with raw RSA.
 * Implemented here with WebCrypto and BigInt so it runs in the browser, the
 * Worker and tests without any dependency. The key material below is the
 * same publicly documented constant set used by NetEase's own web client.
 */
const PRESET_KEY = '0CoJUm6Qyw8W8jud';
const IV = '0102030405060708';
const MODULUS_HEX =
  '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b1536858cc9b3c4037ee503f423964e4cd9a260c2b2bc0bcc59a5e5c0dec7306a0b060daf99c956b66bd98f5db7b52bd3dc248a364685f1b13b7d97de9ca92f5b0d43d944013f2143a054ddf3f89c5efbce29f495039d0ea2';
const EXPONENT = 0x10001n;
const RANDOM_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus <= 1n) return 0n;
  let result = 1n;
  let factor = ((base % modulus) + modulus) % modulus;
  let power = exponent;
  while (power > 0n) {
    if (power & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
    power >>= 1n;
  }
  return result;
}

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(out);
}

export async function aesCbcEncryptBase64(text: string, key: string): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'AES-CBC' },
    false,
    ['encrypt'],
  );
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv: encoder.encode(IV) },
    cryptoKey,
    encoder.encode(text),
  );
  return base64(new Uint8Array(encrypted));
}

/** Raw RSA (no padding) with the public key NetEase uses for the key exchange. */
export function rsaEncrypt(text: string): string {
  const reversed = [...text].reverse().join('');
  let message = 0n;
  for (const byte of new TextEncoder().encode(reversed))
    message = (message << 8n) | BigInt(byte);
  const modulus = BigInt(`0x${MODULUS_HEX}`);
  return modPow(message, EXPONENT, modulus).toString(16).padStart(256, '0');
}

export interface WeapiBody {
  params: string;
  encSecKey: string;
}

/** Encrypt a payload for NetEase's weapi; pass randomKey for deterministic tests. */
export async function weapiParams(
  payload: unknown,
  randomKey?: string,
): Promise<WeapiBody> {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const preset = await aesCbcEncryptBase64(text, PRESET_KEY);
  const key =
    randomKey ??
    Array.from(
      crypto.getRandomValues(new Uint8Array(16)),
      (byte) => RANDOM_ALPHABET[byte % RANDOM_ALPHABET.length],
    ).join('');
  const params = await aesCbcEncryptBase64(preset, key);
  return { params, encSecKey: rsaEncrypt(key) };
}

export const NETEASE_PRESET_KEY = PRESET_KEY;
export const NETEASE_IV = IV;
export const NETEASE_MODULUS_HEX = MODULUS_HEX;
export const NETEASE_EXPONENT = EXPONENT;
