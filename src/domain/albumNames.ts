/** Artist names are not used as album names in Wave. Original file details are kept. */
export function albumIsArtist(album: string | undefined, artist: string | undefined): boolean {
  const normalized = (value: string | undefined) =>
    (value ?? '')
      .normalize('NFKC')
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const name = normalized(album);
  return !!name && name === normalized(artist);
}

/** Display edition separately, without changing stored metadata or album identity. */
export function albumDisplay(value: string): { name: string; single: boolean } {
  const match = /\s*(?:[-–—]\s*single|[([]\s*single\s*[)\]])\s*$/iu.exec(value);
  if (!match || !value.slice(0, match.index).trim()) return { name: value, single: false };
  return { name: value.slice(0, match.index).trim(), single: true };
}
