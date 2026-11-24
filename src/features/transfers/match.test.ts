import { describe, expect, it } from "vitest";
import { matchTransfers, pairKey, type TransferCandidate } from "./match";

const c = (id: string, accountId: string, date: string, amount: number): TransferCandidate => ({ id, accountId, date, amount });

describe("matchTransfers", () => {
  it("pairs a one-to-one outflow and inflow across accounts", () => {
    expect(matchTransfers([c("out", "nubank", "2026-11-10", -50000), c("in", "c6", "2026-11-10", 50000)], new Set())).toEqual({
      pairs: [{ outflowId: "out", inflowId: "in" }],
      review: [],
    });
  });

  it("accepts the inflow up to two days apart, not more", () => {
    const out = c("out", "nubank", "2026-11-10", -50000);
    expect(matchTransfers([out, c("in", "c6", "2026-11-12", 50000)], new Set()).pairs).toHaveLength(1);
    expect(matchTransfers([out, c("in", "c6", "2026-11-13", 50000)], new Set()).pairs).toHaveLength(0);
  });

  it("ignores same-account pairs, other amounts and rejected pairs", () => {
    const out = c("out", "nubank", "2026-11-10", -50000);
    expect(
      matchTransfers(
        [out, c("same", "nubank", "2026-11-10", 50000), c("other", "c6", "2026-11-10", 50001), c("rej", "c6", "2026-11-10", 50000)],
        new Set([pairKey("out", "rej")]),
      ),
    ).toEqual({ pairs: [], review: [] });
  });

  it("sends ambiguous matches to review instead of guessing", () => {
    const { pairs, review } = matchTransfers(
      [
        c("out1", "nubank", "2026-11-10", -10000),
        c("out2", "nubank", "2026-11-11", -10000),
        c("in", "c6", "2026-11-11", 10000),
        c("outA", "c6", "2026-11-20", -2000),
        c("inA", "nubank", "2026-11-20", 2000),
        c("inB", "itau", "2026-11-21", 2000),
      ],
      new Set(),
    );
    expect(pairs).toEqual([]);
    expect(review).toEqual([
      { outflowId: "out1", inflowIds: ["in"] },
      { outflowId: "out2", inflowIds: ["in"] },
      { outflowId: "outA", inflowIds: ["inA", "inB"] },
    ]);
  });

  it("leaves a salary with no matching outflow alone", () => {
    expect(matchTransfers([c("salary", "nubank", "2026-11-05", 800000)], new Set())).toEqual({ pairs: [], review: [] });
  });
});
