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

/**
 * Art-directed palettes for the generated sleeves: a warm paper, a deep ink,
 * a smoked clay and a sage, each with a flat tint for quiet geometry and a
 * hue-rotated accent for the one loud note. No gradients, no glow — the
 * colour discipline does the work.
 */
const PALETTES = [
  { bg: '#f2ede3', fg: '#171512', accent: (h: number) => `hsl(${h} 55% 42%)`, tint: (h: number) => `hsl(${h} 42% 84%)` },
  { bg: '#16171c', fg: '#f0ede4', accent: (h: number) => `hsl(${h} 76% 64%)`, tint: (h: number) => `hsl(${h} 26% 24%)` },
  { bg: '#2a211a', fg: '#f4ead9', accent: (h: number) => `hsl(${h} 72% 60%)`, tint: (h: number) => `hsl(${h} 24% 32%)` },
  { bg: '#e6e9dc', fg: '#1e241f', accent: (h: number) => `hsl(${h} 46% 34%)`, tint: (h: number) => `hsl(${h} 30% 76%)` },
] as const;

/** Flat, geometric marks — one per source, always the small top-left note. */
function sourceGlyph(source: PlaylistSource, accent: string): string {
  if (source === 'daily')
    return `<path d="M34 52 A15 15 0 0 1 64 52 Z" fill="${accent}"/><rect x="29" y="61" width="40" height="4.5" rx="2.25" fill="${accent}"/>`;
  if (source === 'remix')
    return `<path d="M36 41 A14 14 0 0 1 61 35" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/><path d="M62 24 L62.5 38 L50 34.5 Z" fill="${accent}"/><path d="M62 65 A14 14 0 0 1 37 71" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/><path d="M36 82 L35.5 68 L48 71.5 Z" fill="${accent}"/>`;
  return `<rect x="34" y="48" width="6.5" height="22" rx="3.25" fill="${accent}"/><rect x="46.5" y="36" width="6.5" height="34" rx="3.25" fill="${accent}"/><rect x="59" y="42" width="6.5" height="28" rx="3.25" fill="${accent}"/>`;
}

/**
 * Stable Wave sleeves drawn as flat record-sleeve artwork: a single-tint
 * quarter circle, a small geometric source mark, small caps label and a big
 * typographic initial pair. Everything is derived from the playlist id, so a
 * playlist always wears the same cover.
 */
export function playlistIcon(
  id: string,
  name: string,
  source: PlaylistSource = 'personal',
  hue?: number,
): string {
  let hash = 2166136261;
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  const { hue: base } = playlistIconTone(id, hue);
  const palette = PALETTES[hash % PALETTES.length];
  const accent = palette.accent(base);
  const tint = palette.tint(base);
  const letters =
    Array.from(name.trim())
      .filter((c) => /[\p{L}\p{N}]/u.test(c))
      .slice(0, 2)
      .join('')
      .toLocaleUpperCase() || 'W';
  const catalog = `Nº ${String((hash >>> 9) % 1000).padStart(3, '0')}`;
  const quarter = 132 + ((hash >>> 5) % 48); // quiet personalisation, always balanced
  const label = source === 'daily' ? 'DAILY MIX' : source === 'remix' ? 'REMIX' : 'WAVE';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><title>${escape(name)}</title><rect width="320" height="320" fill="${palette.bg}"/><circle cx="320" cy="0" r="${quarter}" fill="${tint}"/><circle cx="320" cy="0" r="${Math.round(quarter * 0.42)}" fill="${accent}" opacity=".9"/>${sourceGlyph(source, accent)}<text x="84" y="62" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" font-size="15" font-weight="700" letter-spacing="3.4" fill="${palette.fg}" opacity=".82">${label}</text><text x="290" y="283" text-anchor="end" font-family="ui-monospace,'SF Mono',Menlo,monospace" font-size="11" letter-spacing="1.6" fill="${palette.fg}" opacity=".55">${catalog}</text><rect x="30" y="176" width="52" height="5" fill="${accent}"/><text x="26" y="287" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" font-size="104" font-weight="800" letter-spacing="-3" fill="${palette.fg}">${escape(letters)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
