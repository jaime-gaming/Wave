/** Create another snapshot without silently giving it the same name as an existing one. */
export function remixPlaylistName(label: string, existing: readonly string[]): string {
  const base = `Remix · ${label}`.slice(0, 100);
  const names = new Set(existing.map((name) => name.trim().toLocaleLowerCase()));
  if (!names.has(base.toLocaleLowerCase())) return base;
  for (let number = 2; ; number++) {
    const suffix = ` (${number})`;
    const candidate = base.slice(0, 100 - suffix.length).trimEnd() + suffix;
    if (!names.has(candidate.toLocaleLowerCase())) return candidate;
  }
}
