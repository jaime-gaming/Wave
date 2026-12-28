import { describe, expect, it } from 'vitest';
import { parseTurnResponse, DEFAULT_ICE_SERVERS } from './iceServers';

const grant = {
  configured: true,
  urls: ['turn:turn.test:3478?transport=udp', 'turns:turn.test:5349?transport=tcp'],
  username: '1735000000:wave',
  credential: 'abc123+/=',
  ttl: 1800,
};

describe('parseTurnResponse', () => {
  it('accepts a well-formed grant', () => {
    expect(parseTurnResponse(grant)).toEqual({
      urls: grant.urls,
      username: grant.username,
      credential: grant.credential,
      ttl: 1800,
    });
  });

  it('rejects unconfigured and malformed grants', () => {
    expect(parseTurnResponse({ configured: false })).toBeNull();
    expect(parseTurnResponse(null)).toBeNull();
    expect(parseTurnResponse('nope')).toBeNull();
    expect(parseTurnResponse({ ...grant, urls: [] })).toBeNull();
    expect(parseTurnResponse({ ...grant, urls: ['turn:turn.test/path:3478'] })).toBeNull();
    expect(parseTurnResponse({ ...grant, urls: ['turns:turn.test:99999'], ttl: 1800 })).toBeNull();
    expect(parseTurnResponse({ ...grant, username: 'has spaces inside' })).toBeNull();
    expect(parseTurnResponse({ ...grant, username: 'x'.repeat(385) })).toBeNull();
    expect(parseTurnResponse({ ...grant, username: 'opaque-token-abc123' })).not.toBeNull();
    expect(parseTurnResponse({ ...grant, credential: '' })).toBeNull();
    expect(parseTurnResponse({ ...grant, credential: 'x'.repeat(1025) })).toBeNull();
    expect(parseTurnResponse({ ...grant, ttl: 30 })).toBeNull();
    expect(parseTurnResponse({ ...grant, ttl: 86401 })).toBeNull();
    expect(parseTurnResponse({ ...grant, ttl: Number.NaN })).toBeNull();
    expect(
      parseTurnResponse({ ...grant, urls: Array.from({ length: 9 }, () => grant.urls[0]) }),
    ).toBeNull();
  });

  it('defaults stay STUN-only and are non-empty', () => {
    expect(DEFAULT_ICE_SERVERS.length).toBeGreaterThan(0);
    expect(DEFAULT_ICE_SERVERS[0].urls).toEqual(
      expect.arrayContaining(['stun:stun.cloudflare.com:3478']),
    );
  });
});
