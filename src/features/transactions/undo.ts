import type { TransactionKind } from "./kind";

/** What a bulk or kind change can touch on a transaction; enough to put it back. */
export type UndoState = {
  kind: TransactionKind;
  categoryId: string | null;
  projectId: string | null;
  transferPeerId: string | null;
  /** ISO timestamp. */
  reviewedAt: string | null;
};

export type UndoRow = { id: string; before: UndoState; after: UndoState };

/** The rows a change altered, as they were and as it left them. Lives in the client until the toast goes. */
export type UndoSnapshot = { rows: UndoRow[] };

/** Past this many altered rows the change can't be undone (the snapshot travels in the request). */
export const UNDO_MAX_ROWS = 1000;

export function sameState(a: UndoState, b: UndoState): boolean {
  return (
    a.kind === b.kind &&
    a.categoryId === b.categoryId &&
    a.projectId === b.projectId &&
    a.transferPeerId === b.transferPeerId &&
    a.reviewedAt === b.reviewedAt
  );
}

/**
 * Pairs the states read before and after a change into a snapshot of the rows it altered.
 * Null when nothing changed or there are too many rows to undo.
 */
export function buildSnapshot(
  before: (UndoState & { id: string })[],
  after: (UndoState & { id: string })[],
): UndoSnapshot | null {
  const afterById = new Map(after.map(({ id, ...state }) => [id, state]));
  const rows: UndoRow[] = [];
  for (const { id, ...state } of before) {
    const next = afterById.get(id);
    if (next && !sameState(state, next)) rows.push({ id, before: state, after: next });
  }
  if (rows.length === 0 || rows.length > UNDO_MAX_ROWS) return null;
  return { rows };
}

/**
 * Rows that are no longer as the change left them (edited, re-paired or deleted since).
 * Undo only runs when there are none: a partial undo would be worse than none.
 */
export function undoConflicts(snapshot: UndoSnapshot, current: (UndoState & { id: string })[]): string[] {
  const currentById = new Map(current.map(({ id, ...state }) => [id, state]));
  return snapshot.rows.filter((r) => {
    const now = currentById.get(r.id);
    return !now || !sameState(now, r.after);
  }).map((r) => r.id);
}

/** Transfer pairs the change undid, which undo pairs again (and forgets their rejection). Each pair once. */
export function restoredPairs(snapshot: UndoSnapshot): [string, string][] {
  const seen = new Set<string>();
  const pairs: [string, string][] = [];
  for (const { id, before, after } of snapshot.rows) {
    const peer = before.transferPeerId;
    if (!peer || after.transferPeerId === peer) continue;
    const key = [id, peer].sort().join(":");
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push([id, peer]);
  }
  return pairs;
}
