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

/** Stable Wave sleeves use distinct visual languages for personal lists, Daily Mix and Remix. */
export function playlistIcon(
  id: string,
  name: string,
  source: PlaylistSource = 'personal',
): string {
  let hash = 2166136261;
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  const tones = [
    ['#273b60', '#a8c2f2'],
    ['#493954', '#e0bedb'],
    ['#284c48', '#a9d8ca'],
    ['#5a4037', '#e8c1a8'],
    ['#383c64', '#c4c9fa'],
    ['#533b4b', '#e2bbcd'],
  ];
  const [background, ink] = tones[hash % tones.length];
  const letters = Array.from(name.trim()).slice(0, 2).join('').toLocaleUpperCase();
  const amplitude = 22 + ((hash >>> 8) % 18);
  const motif =
    source === 'daily'
      ? `<circle cx="160" cy="140" r="78" fill="${ink}" opacity=".16"/><circle cx="160" cy="140" r="52" fill="${ink}" opacity=".86"/><path d="M42 220 Q90 188 138 220 T234 220 T330 220" fill="none" stroke="${ink}" stroke-width="8" opacity=".9"/><path d="M-10 245 Q38 213 86 245 T182 245 T278 245 T374 245" fill="none" stroke="${ink}" stroke-width="3" opacity=".45"/>`
      : source === 'remix'
        ? `<circle cx="160" cy="148" r="104" fill="none" stroke="${ink}" stroke-width="2" opacity=".35"/><circle cx="160" cy="148" r="75" fill="none" stroke="${ink}" stroke-width="20" stroke-dasharray="100 22 40 20" transform="rotate(-36 160 148)" opacity=".8"/><circle cx="160" cy="148" r="38" fill="${ink}" opacity=".18"/><path d="M121 148 C139 148 140 125 158 125 S178 171 199 171" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`
        : `<circle cx="160" cy="145" r="105" fill="${ink}" opacity=".09"/><circle cx="160" cy="145" r="78" fill="none" stroke="${ink}" stroke-width="1.5" opacity=".24"/><path d="M52 145 C78 145 78 ${145 - amplitude} 105 ${145 - amplitude} S132 ${145 + amplitude} 160 ${145 + amplitude} S188 ${145 - amplitude} 215 ${145 - amplitude} S242 145 268 145" fill="none" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>`;
  const label = source === 'daily' ? 'DAILY MIX' : source === 'remix' ? 'REMIX' : 'WAVE';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><title>${escape(name)}</title><defs><linearGradient id="base" x2="1" y2="1"><stop stop-color="${background}"/><stop offset="1" stop-color="#101523"/></linearGradient><radialGradient id="glow"><stop stop-color="${ink}" stop-opacity=".28"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></radialGradient></defs><rect width="320" height="320" rx="32" fill="url(#base)"/><circle cx="250" cy="55" r="165" fill="url(#glow)"/><path d="M0 260 Q90 215 180 260 T360 260 M0 274 Q90 229 180 274 T360 274" fill="none" stroke="${ink}" stroke-width="1" opacity=".14"/>${motif}<text x="32" y="290" font-family="system-ui,sans-serif" font-size="17" font-weight="700" letter-spacing="2" fill="${ink}">${escape(letters)}</text><text x="288" y="290" text-anchor="end" font-family="system-ui,sans-serif" font-size="11" font-weight="700" letter-spacing="2" fill="${ink}" opacity=".8">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
