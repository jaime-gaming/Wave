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
