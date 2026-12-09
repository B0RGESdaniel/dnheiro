import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { matchTransfers, pairKey, transferWindowStart, type TransferCandidate } from "./match";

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

describe("transferWindowStart", () => {
  const since = "2026-11-10";
  /** What the full history decides for outflows from `since` on, and what the window decides. */
  const both = (candidates: TransferCandidate[], rejections = new Set<string>()) => {
    const dateOf = new Map(candidates.map((x) => [x.id, x.date]));
    const keep = <T extends { outflowId: string }>(list: T[]) => list.filter((x) => dateOf.get(x.outflowId)! >= since);
    const full = matchTransfers(candidates, rejections);
    const windowed = matchTransfers(candidates.filter((x) => x.date >= transferWindowStart(since)), rejections);
    return { full: { pairs: keep(full.pairs), review: keep(full.review) }, windowed: { pairs: keep(windowed.pairs), review: keep(windowed.review) } };
  };

  it("keeps an outflow on the edge in review when an older outflow competes for its inflow", () => {
    // The inflow two days before `since` is wanted by the outflow on `since` and one four days before.
    const { full, windowed } = both([
      c("edge", "nubank", since, -10000),
      c("old", "nubank", addDays(since, -4), -10000),
      c("in", "c6", addDays(since, -2), 10000),
    ]);
    expect(full.review).toEqual([{ outflowId: "edge", inflowIds: ["in"] }]);
    expect(windowed).toEqual(full);
  });

  it("decides every outflow from the window on as the whole history does", () => {
    // Deterministic pseudo-random histories: few amounts and accounts, so outflows compete.
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let round = 0; round < 200; round++) {
      const candidates = Array.from({ length: 40 }, (_, i) =>
        c(`x${i}`, ["nubank", "c6", "itau"][next(3)]!, addDays(since, next(30) - 15), (next(2) ? 1 : -1) * [100, 200, 300][next(3)]!),
      );
      const rejections = new Set([pairKey(`x${next(40)}`, `x${next(40)}`)]);
      const { full, windowed } = both(candidates, rejections);
      expect(windowed).toEqual(full);
    }
  });
});

