# Optional TURN relay for device linking

**Leer en español: [TURN.es.md](TURN.es.md).**

**Reviewed 28 December 2026.** Wave's device linking connects two devices with WebRTC. On friendly
networks the public STUN servers are enough; on restrictive networks (symmetric NATs, some mobile
carriers, some corporate firewalls) only a TURN relay can carry the traffic. This document is the
deployment runbook for enabling that relay. It is optional: without it, everything works except the
pairs that STUN cannot traverse.

## What ships in Wave

- `POST /api/pair/turn` on the Wave rendezvous Worker (`src/worker/pairingRelay.ts`). Same-origin,
  POST-only, served before the rooms/rate-limit checks. It mints **ephemeral** credentials using the
  coturn REST scheme:
  - `username` = `<unix-expiry-seconds>:wave`
  - `credential` = base64 of HMAC-SHA1 over the username with `TURN_SECRET`
  - `ttl` = the requested lifetime, default 1800 s, clamped to [60, 86400]
  - response = `{configured: true, urls: [...], username, credential, ttl}` where `urls` are
    `turn:<host>:<TURN_PORT>?transport=udp`, `turn:<host>:<TURN_PORT>?transport=tcp` and
    `turns:<host>:<TURN_TLS_PORT>?transport=tcp`
- With `TURN_SECRET`/`TURN_HOST` unset (or invalid), the endpoint answers `{configured: false}` and
  every app falls back to STUN-only exactly as before.
- All four transports fetch the grant **before** opening the peer connection and add it alongside
  the public STUN entries (`src/sync/iceServers.ts` on the web; `WaveRelayClient.turnGrant()` in the
  Android, iOS and Windows apps). Any failure — offline relay, malformed grant, missing
  configuration — leaves the STUN-only defaults; linking never breaks because the TURN lookup failed.
- The grant is validated strictly on the client (URL shape and port range, username shape,
  credential length, TTL range). Anything unexpected is discarded and the STUN defaults are used.
- ICE can switch between candidate pairs gathered at pairing time (host ↔ srflx ↔ relay)
  if the network changes mid-session, but an ICE restart can never be signalled after pairing —
  a permanently failed link closes and must be paired again. There is no Bluetooth-like discovery.
- No long-lived TURN password ever exists and no credential is derived on the client; the secret
  never leaves the Worker.

## What this does **not** do

- It is **not deployed by default**. Until a coturn server is running and the variables below are
  set on the `wave` Worker, cross-network linking is not guaranteed and `POST /api/pair/turn`
  answers `{configured: false}`. Nothing about a merge or a deploy of this repository changes that.
- It is not exercised end to end in CI: the minting endpoint is unit-tested (HMAC check, TTL clamp,
  host validation, origin check) and the client validation/fallback is unit-tested on the web, but
  no automated test links two real devices across two networks. Verify on real devices before
  announcing cross-network linking.
- It is not a substitute for user verification: the six-digit SAS is the authentication. The TURN
  relay is transport only and never sees plaintext application data (the channel is
  AES-256-GCM-encrypted end to end).

## Deploying coturn

You need a server with a public IPv4 address (a small VM is enough; TURN relays traffic, so size
the bandwidth). Example `/etc/turnserver.conf` (coturn ≥ 4.5):

```conf
# Listener
listening-port=3478
tls-listening-port=5349
external-ip=<PUBLIC_IP>/<PRIVATE_IP>   # only if behind 1:1 NAT

# Auth: shared secret with the Worker (ephemeral REST credentials)
use-auth-secret
static-auth-secret=<TURN_SECRET, identical to the wrangler secret>
realm=wave.jaime-gaming.com

# Hygiene
fingerprint
no-multicast-peers
no-cli
no-tlsv1
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
# Optional but recommended: quota so a leaked or misused grant expires usefully
# total-quota=100
```

Get or create a certificate for `turns:` (e.g. Let's Encrypt) and reference it with
`cert=`/`pkey=`, or terminate TLS with a load balancer in front of coturn.

Open `3478/udp`, `3478/tcp` and `5349/tcp` in the firewall/security group.

## Configuring the Wave Worker

```sh
# The shared secret (same value as static-auth-secret in turnserver.conf):
npx wrangler secret put TURN_SECRET

# Plain (non-secret) settings; TURN_PORT/TLS_PORT default to 3478/5349, TTL to 1800:
npx wrangler secret put TURN_HOST   # or a [vars] entry; the host must be a bare hostname, no scheme
```

`TURN_HOST` is validated as a bare DNS hostname (letters, digits, dots and hyphens, no scheme,
port, path, user info or wildcard). `TURN_PORT` and `TURN_TLS_PORT` must be 1–65535; `TURN_TTL`
must be 60–86400 seconds. To remove TURN, delete `TURN_SECRET`; the endpoint returns
`{configured: false}` and clients silently go back to STUN-only.

Create a draft PR / redeploy the Worker so `/api/pair/turn` is live, then verify:

```sh
curl -s -X POST https://<your-wave-host>/api/pair/turn \
  -H 'content-type: application/json' -d '{}'
# Expect: {"configured":true,"urls":["turn:<host>:3478?transport=udp",...],"username":"<exp>:wave","credential":"...","ttl":1800}
```

Sanity checks on the answer: `username` expires within `ttl` seconds; `credential` must match
`base64(HMAC-SHA1(TURN_SECRET, username))`; `urls` must match the hostnames you configured.
The conformance-style test in `src/worker/pairingRelay.test.ts` does exactly this comparison.

## Troubleshooting

- `{configured:false}` after setting the secret: the Worker was not redeployed, or `TURN_HOST`
  fails the hostname validation (check for a stray `turn:` prefix or trailing dot is fine, a slash
  is not).
- `lt-cred-mech` vs `use-auth-secret`: Wave uses the shared-secret REST scheme only; static users
  are not supported.
- 403/timeout reaching the relay at pairing time: check the firewall and `denied-peer-ip` ranges;
  symmetric NATs often need `turns:5349` (TCP) specifically.
- Relaying audio-sized video — Wave only relays data-channel traffic (library metadata and, on
  request, audio chunks); mirror your STUN policy accordingly.

## Privacy

The coturn server sees IP addresses and traffic volume, not contents: the WebRTC data channel is
AES-256-GCM end to end with keys derived on each device. Rooms, rate limits and the TURN endpoint
store nothing about the music. Relay logs should still be configured to match your retention policy.
