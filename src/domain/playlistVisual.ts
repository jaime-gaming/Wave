const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );

/** A stable Wave sleeve; custom covers always take precedence. */
export function playlistIcon(id: string, name: string): string {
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><title>${escape(name)}</title><rect width="320" height="320" rx="32" fill="${background}"/><circle cx="160" cy="154" r="105" fill="${ink}" opacity=".09"/><circle cx="160" cy="154" r="78" fill="none" stroke="${ink}" stroke-width="1.5" opacity=".24"/><path d="M52 154 C78 154 78 ${154 - amplitude} 105 ${154 - amplitude} S132 ${154 + amplitude} 160 ${154 + amplitude} S188 ${154 - amplitude} 215 ${154 - amplitude} S242 154 268 154" fill="none" stroke="${ink}" stroke-width="7" stroke-linecap="round"/><path d="M52 154h216" fill="none" stroke="${ink}" stroke-width="1" opacity=".22"/><text x="32" y="290" font-family="system-ui,sans-serif" font-size="17" font-weight="700" letter-spacing="2" fill="${ink}">${escape(letters)}</text><text x="288" y="290" text-anchor="end" font-family="system-ui,sans-serif" font-size="11" font-weight="700" letter-spacing="2" fill="${ink}" opacity=".7">WAVE</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
