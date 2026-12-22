/**
 * Baseline hardening for the whole site, applied to the static assets and to
 * direct Worker responses. The app is local-first and never relies on remote
 * scripts or frames beyond YouTube's embed; anything else is refused. YouTube
 * iframes only ever point at youtube-nocookie.com.
 *
 * Kept in its own module on purpose: a module-level export from the Worker
 * entry that is not a handler (string constants) makes workerd refuse to
 * start, so the policy itself is not exported from `src/worker/index.ts`.
 * `src/worker/headers.test.ts` keeps this file identical to public/_headers.
 */
// The one inline script index.html ships: the JSON-LD structured-data block.
// Keep the hash in sync with that block — src/worker/headers.test.ts checks.
export const JSON_LD_SCRIPT_SHA256 = 'sha256-hZztHCJpRnNYmKqlOzodpsS66OupPTi7Musble7GbVE=';

// Must stay identical to the Content-Security-Policy in public/_headers.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' '${JSON_LD_SCRIPT_SHA256}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  // Lyric/catalogue lookups, Clip Search instances and artwork hosts are
  // plain TLS JSON/media endpoints; WebRTC itself is not governed by CSP.
  "connect-src 'self' https:",
  'frame-src https://www.youtube.com https://www.youtube-nocookie.com',
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  // No upgrade-insecure-requests on purpose: the site is HTTPS-only in
  // production, and the directive would break the plain-http local preview.
].join('; ');

// Fallbacks that match public/_headers — the assets layer serves the same
// values, and tests/headers.test.ts keeps the two files in step.
export const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'SAMEORIGIN',
  // The QR scanner needs the camera; nothing else needs sensors or trackers.
  'permissions-policy': 'camera=(self), microphone=(), geolocation=(), interest-cohort=()',
};

export function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
