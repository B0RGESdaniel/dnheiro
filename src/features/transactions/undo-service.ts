import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { transactions, transferRejections } from "@/db/schema";
import { restoredPairs, undoConflicts, type UndoSnapshot, type UndoState } from "./undo";

const RESTORE_CHUNK = 500;

async function readStates(ids: string[]): Promise<(UndoState & { id: string })[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({
      id: transactions.id,
      kind: transactions.kind,
      categoryId: transactions.categoryId,
      projectId: transactions.projectId,
      transferPeerId: transactions.transferPeerId,
      reviewedAt: transactions.reviewedAt,
    })
    .from(transactions)
    .where(inArray(transactions.id, ids));
  return rows.map((r) => ({ ...r, reviewedAt: r.reviewedAt?.toISOString() ?? null }));
}

/**
 * The undoable state of `ids` and of their transfer peers (a change may unpair them), read
 * before a change. Pass the returned ids to `readUndoStates` after it.
 */
export async function readUndoStatesWithPeers(ids: string[]): Promise<(UndoState & { id: string })[]> {
  const rows = await readStates(ids);
  const known = new Set(rows.map((r) => r.id));
  const peers = [...new Set(rows.flatMap((r) => (r.transferPeerId && !known.has(r.transferPeerId) ? [r.transferPeerId] : [])))];
  return [...rows, ...(await readStates(peers))];
}

export const readUndoStates = readStates;

export type RestoreResult = { ok: true; restored: number } | { ok: false; conflicts: number };

/** Puts the snapshot's rows back as they were, all or nothing; undone transfer pairs are paired again. */
export async function restoreSnapshot(snapshot: UndoSnapshot): Promise<RestoreResult> {
  const current = await readStates(snapshot.rows.map((r) => r.id));
  const conflicts = undoConflicts(snapshot, current);
  if (conflicts.length > 0) return { ok: false, conflicts: conflicts.length };

  const updates = [];
  for (let i = 0; i < snapshot.rows.length; i += RESTORE_CHUNK) {
    const values = sql.join(
      snapshot.rows.slice(i, i + RESTORE_CHUNK).map(
        ({ id, before: b }) =>
          sql`(${id}::uuid, ${b.kind}::transaction_kind, ${b.categoryId}::uuid, ${b.projectId}::uuid, ${b.transferPeerId}::uuid, ${b.reviewedAt}::timestamptz)`,
      ),
      sql`, `,
    );
    updates.push(
      db.execute(sql`
        update ${transactions} set
          kind = v.kind, category_id = v.category_id, project_id = v.project_id,
          transfer_peer_id = v.transfer_peer_id, reviewed_at = v.reviewed_at
        from (values ${values}) as v(id, kind, category_id, project_id, transfer_peer_id, reviewed_at)
        where ${transactions.id} = v.id`),
    );
  }
  const pairs = restoredPairs(snapshot);
  const forget = pairs.length
    ? [
        db
          .delete(transferRejections)
          .where(
            or(
              ...pairs.flatMap(([a, b]) => [
                and(eq(transferRejections.outflowId, a), eq(transferRejections.inflowId, b)),
                and(eq(transferRejections.outflowId, b), eq(transferRejections.inflowId, a)),
              ]),
            ),
          ),
      ]
    : [];
  const [first, ...rest] = [...updates, ...forget];
  if (first) await db.batch([first, ...rest]);
  return { ok: true, restored: snapshot.rows.length };
}
