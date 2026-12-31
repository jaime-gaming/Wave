import { onlineFeaturesEnabled } from '../ui/network';
import { STUN_URL } from './transport';
import { turnServers } from './rendezvous';

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: [STUN_URL, 'stun:stun.cloudflare.com:3478'] },
];

export interface TurnGrant {
  urls: string[];
  username: string;
  credential: string;
  ttl: number;
}

const TURN_URL =
  /^turns?:([a-z0-9][a-z0-9.-]{0,252}[a-z0-9])(?::([0-9]{1,5}))?(?:\?transport=(udp|tcp))?$/iu;

/** Validates the Worker's TURN response; anything unexpected falls back to STUN-only. */
export function parseTurnResponse(value: unknown): TurnGrant | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v.configured !== true) return null;
  const { urls, username, credential, ttl } = v;
  if (!Array.isArray(urls) || urls.length < 1 || urls.length > 8) return null;
  for (const url of urls) {
    const match = typeof url === 'string' ? TURN_URL.exec(url) : null;
    if (!match) return null;
    if (match[2] !== undefined) {
      const port = Number(match[2]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    }
  }
  // coturn REST usernames look like "<expiry>:wave"; Cloudflare Realtime TURN
  // mints its own opaque printable tokens, so accept any bounded printable ASCII.
  if (typeof username !== 'string' || !/^[!-~]{1,384}$/u.test(username)) return null;
  if (typeof credential !== 'string' || credential.length < 1 || credential.length > 1024)
    return null;
  if (typeof ttl !== 'number' || !Number.isFinite(ttl) || ttl < 60 || ttl > 86400) return null;
  return { urls: urls as string[], username, credential, ttl };
}

/**
 * ICE servers for a pairing attempt: the public STUN defaults plus the relay's
 * ephemeral TURN credentials when the deployment provides them. Any failure
 * (offline, relay down, malformed grant) leaves the STUN defaults, so linking
 * never breaks because of the TURN lookup.
 */
export async function resolveIceServers(): Promise<RTCIceServer[]> {
  if (!onlineFeaturesEnabled()) return DEFAULT_ICE_SERVERS;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const grant = parseTurnResponse(await turnServers(controller.signal));
      if (!grant) return DEFAULT_ICE_SERVERS;
      return [
        ...DEFAULT_ICE_SERVERS,
        { urls: grant.urls, username: grant.username, credential: grant.credential },
      ];
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return DEFAULT_ICE_SERVERS;
  }
}
