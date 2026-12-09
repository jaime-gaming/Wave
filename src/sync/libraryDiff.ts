/**
 * Pure planning primitive for a future full-library sync. This is not wired to
 * pairing or storage: callers must authenticate peers and verify all bytes.
 * A baseline is the last snapshot acknowledged by BOTH devices, never merely
 * the last snapshot sent. Absence is not a deletion (the index may be partial).
 */
export interface LibraryRevision {
  id: string;
  metadataHash: string;
  /** SHA-256 of the complete file, or null for entries without local audio. */
  fileHash: string | null;
}

export type SyncPlanItem =
  | { id: string; action: 'send' | 'receive'; metadata: boolean; file: boolean }
  | { id: string; action: 'conflict' };

export function planLibrarySync(
  baseline: readonly LibraryRevision[],
  local: readonly LibraryRevision[],
  remote: readonly LibraryRevision[],
): SyncPlanItem[] {
  const index = (entries: readonly LibraryRevision[]) => {
    const map = new Map<string, LibraryRevision>();
    for (const entry of entries) {
      if (
        !entry.id ||
        map.has(entry.id) ||
        !/^[0-9a-f]{64}$/u.test(entry.metadataHash) ||
        (entry.fileHash !== null && !/^[0-9a-f]{64}$/u.test(entry.fileHash))
      ) {
        throw new Error('Invalid or duplicate library revision');
      }
      map.set(entry.id, entry);
    }
    return map;
  };
  const base = index(baseline),
    left = index(local),
    right = index(remote);
  const ids = [...new Set([...left.keys(), ...right.keys()])].sort();
  const plan: SyncPlanItem[] = [];
  const same = (a: LibraryRevision | undefined, b: LibraryRevision | undefined) =>
    !!a && !!b && a.metadataHash === b.metadataHash && a.fileHash === b.fileHash;
  for (const id of ids) {
    const before = base.get(id),
      a = left.get(id),
      b = right.get(id);
    if (same(a, b)) continue;
    // Missing entries in an incomplete or restored index never delete data.
    if (!a || !b) {
      if (before) {
        plan.push({ id, action: 'conflict' });
        continue;
      }
      const source = a ?? b!;
      plan.push({
        id,
        action: a ? 'send' : 'receive',
        metadata: true,
        file: source.fileHash !== null,
      });
      continue;
    }
    if (before && (same(a, before) || same(b, before))) {
      const send = same(b, before);
      const source = send ? a : b;
      const target = send ? b : a;
      // File removal is destructive and needs an explicit conflict decision.
      if (target.fileHash !== null && source.fileHash === null) {
        plan.push({ id, action: 'conflict' });
        continue;
      }
      plan.push({
        id,
        action: send ? 'send' : 'receive',
        metadata: source.metadataHash !== target.metadataHash,
        file: source.fileHash !== target.fileHash && source.fileHash !== null,
      });
    } else plan.push({ id, action: 'conflict' });
  }
  return plan;
}
