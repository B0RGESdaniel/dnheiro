import { describe, expect, it } from "vitest";
import { buildSnapshot, restoredPairs, undoConflicts, UNDO_MAX_ROWS, type UndoState } from "./undo";

const base: UndoState = { kind: "regular", categoryId: null, projectId: null, transferPeerId: null, reviewedAt: null };
const row = (id: string, patch: Partial<UndoState> = {}) => ({ id, ...base, ...patch });

describe("buildSnapshot", () => {
  it("keeps only rows the change altered", () => {
    const snap = buildSnapshot(
      [row("a"), row("b", { categoryId: "c1" })],
      [row("a", { categoryId: "c1", reviewedAt: "2026-12-09T10:00:00.000Z" }), row("b", { categoryId: "c1" })],
    );
    expect(snap?.rows).toEqual([
      { id: "a", before: base, after: { ...base, categoryId: "c1", reviewedAt: "2026-12-09T10:00:00.000Z" } },
    ]);
  });

  it("is null when nothing changed", () => {
    expect(buildSnapshot([row("a")], [row("a")])).toBeNull();
  });

  it("is null past the limit", () => {
    const ids = Array.from({ length: UNDO_MAX_ROWS + 1 }, (_, i) => `t${i}`);
    expect(buildSnapshot(ids.map((id) => row(id)), ids.map((id) => row(id, { kind: "transfer" })))).toBeNull();
  });

  it("includes a peer leg changed along", () => {
    const snap = buildSnapshot(
      [row("a", { kind: "transfer", transferPeerId: "b" }), row("b", { kind: "transfer", transferPeerId: "a" })],
      [row("a", { kind: "income" }), row("b")],
    );
    expect(snap?.rows.map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("undoConflicts", () => {
  const snap = buildSnapshot([row("a"), row("b")], [row("a", { categoryId: "c1" }), row("b", { categoryId: "c1" })])!;

  it("is empty when rows are as the change left them", () => {
    expect(undoConflicts(snap, [row("a", { categoryId: "c1" }), row("b", { categoryId: "c1" })])).toEqual([]);
  });

  it("lists rows edited or gone since", () => {
    expect(undoConflicts(snap, [row("a", { categoryId: "c2" })])).toEqual(["a", "b"]);
  });
});

describe("restoredPairs", () => {
  it("returns each undone pair once", () => {
    const snap = buildSnapshot(
      [row("a", { kind: "transfer", transferPeerId: "b" }), row("b", { kind: "transfer", transferPeerId: "a" }), row("c")],
      [row("a"), row("b"), row("c", { categoryId: "c1" })],
    )!;
    expect(restoredPairs(snap)).toEqual([["a", "b"]]);
  });
});
