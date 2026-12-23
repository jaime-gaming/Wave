import { hashHue } from './palette';
import type { Playlist, PlaylistSource } from './types';

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );

/** Older saved mixes did not record their source; recognise only Wave's own descriptions. */
export function playlistSource(playlist: Playlist): PlaylistSource {
  if (playlist.source === 'daily' || playlist.source === 'remix') return playlist.source;
  if (playlist.source === 'personal') return 'personal';
  if (/^Saved from your local .+-based daily mix\.$/u.test(playlist.description)) return 'daily';
  if (/^(Saved from Remix for |Guardada desde Remix para )/u.test(playlist.description))
    return 'remix';
  return 'personal';
}

/** The hue and strength a generated playlist sleeve imposes on Wave's surfaces. */
export function playlistIconTone(id: string, hue?: number): { hue: number; saturation: number } {
  const tone = hue ?? hashHue(id);
  return { hue: ((tone % 360) + 360) % 360, saturation: 46 };
}

/** hsl for the sleeve's palette, offset from the base hue. */
const tone = (hue: number) => (delta: number, s: number, l: number, alpha?: number) =>
  `hsl(${(((hue + delta) % 360) + 360) % 360} ${s}% ${l}%${alpha === undefined ? '' : ` / ${alpha}`})`;

/** Stable Wave sleeves, drawn from the same hue family the surfaces consume. */
export function playlistIcon(
  id: string,
  name: string,
  source: PlaylistSource = 'personal',
  hue?: number,
): string {
  let hash = 2166136261;
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  const { hue: base, saturation } = playlistIconTone(id, hue);
  const paint = tone(base);
  const background = paint(-14, saturation, 22);
  const backgroundDeep = paint(-22, Math.max(30, saturation - 12), 8);
  const accent = paint(8, 82, 78);
  const accentSoft = paint(-24, 55, 62);
  const highlight = paint(14, 90, 88);
  const ink = paint(0, 26, 93);
  const letters =
    Array.from(name.trim())
      .filter((c) => /[\p{L}\p{N}]/u.test(c))
      .slice(0, 2)
      .join('')
      .toLocaleUpperCase() || 'W';
  const barHeights = [0.36, 0.62, 0.92, 0.54, 0.78].map(
    (h, i) => Math.round(h * (46 + ((hash >>> (i * 4 + 3)) % 26))) + 'px',
  );
  const bars = barHeights
    .map(
      (h, i) =>
        `<rect x="${76 + i * 34}" y="${196 - Number.parseFloat(h)}" width="14" height="${h}" rx="7" fill="url(#barGrad)" opacity="${0.72 + i * 0.07}"/>`,
    )
    .join('');
  const motif =
    source === 'daily'
      ? `<path d="M70 176 A90 90 0 0 1 250 176" fill="none" stroke="${accent}" stroke-width="10" stroke-linecap="round" opacity=".92"/><path d="M88 176 A72 72 0 0 1 232 176" fill="none" stroke="${accentSoft}" stroke-width="4" stroke-linecap="round" opacity=".6"/><circle cx="160" cy="176" r="13" fill="${highlight}"/><path d="M60 208 H260" stroke="${ink}" stroke-width="2" opacity=".22"/>`
      : source === 'remix'
        ? `<path d="M92 132 A74 74 0 0 1 236 118" fill="none" stroke="${accent}" stroke-width="9" stroke-linecap="round"/><path d="M238 92 L236 120 L208 117 Z" fill="${accent}"/><path d="M228 208 A74 74 0 0 1 84 222" fill="none" stroke="${accentSoft}" stroke-width="9" stroke-linecap="round"/><path d="M82 262 L84 234 L112 237 Z" fill="${accentSoft}"/>`
        : bars;
  // The sleeve identifies the playlist, not the app: DAILY MIX and REMIX
  // badges mark Wave's generated mixes, but a personal playlist carries no
  // Wave wordmark or logo.
  const label = source === 'daily' ? 'DAILY MIX' : source === 'remix' ? 'REMIX' : null;
  const labelEl = label
    ? `<text x="286" y="291" text-anchor="end" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" font-size="10.5" font-weight="700" letter-spacing="2.4" fill="${accent}" opacity=".95">${label}</text>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><title>${escape(name)}</title><defs><linearGradient id="bg" x2=".9" y2="1"><stop stop-color="${background}"/><stop offset="1" stop-color="${backgroundDeep}"/></linearGradient><radialGradient id="spot" cx=".78" cy=".18" r=".75"><stop stop-color="${accent}" stop-opacity=".5"/><stop offset=".55" stop-color="${accent}" stop-opacity=".08"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient><linearGradient id="sheen" x1="0" y1="0" x2=".62" y2=".58"><stop stop-color="#ffffff" stop-opacity=".3"/><stop offset=".38" stop-color="#ffffff" stop-opacity=".06"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient><linearGradient id="barGrad" x1="0" y1="1" x2="0" y2="0"><stop stop-color="${accentSoft}"/><stop offset="1" stop-color="${highlight}"/></linearGradient></defs><rect width="320" height="320" rx="34" fill="url(#bg)"/><rect width="320" height="320" rx="34" fill="url(#spot)"/><rect width="320" height="320" rx="34" fill="url(#sheen)"/><circle cx="160" cy="148" r="118" fill="none" stroke="${ink}" stroke-width="1.2" opacity=".1"/><circle cx="160" cy="148" r="88" fill="none" stroke="${ink}" stroke-width="1" opacity=".08"/>${motif}<text x="34" y="291" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" font-size="19" font-weight="800" letter-spacing="3" fill="${ink}" opacity=".94">${escape(letters)}</text>${labelEl}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
