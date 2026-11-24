import { describe, expect, it } from "vitest";
import { assignExternalIds } from "./external-id";
import type { RawTransaction } from "./types";

function tx(overrides: Partial<RawTransaction> = {}): RawTransaction {
  return {
    externalId: null,
    date: "2026-03-17",
    amount: -3000,
    description: "Pix recusado",
    installment: null,
    ...overrides,
  };
}

describe("assignExternalIds", () => {
  it("is deterministic across imports", () => {
    const [a] = assignExternalIds([tx()]);
    const [b] = assignExternalIds([tx()]);
    expect(a?.externalId).toBe(b?.externalId);
    expect(a?.externalId).toMatch(/^h:[0-9a-f]{32}$/);
  });

  it("keeps identical rows on the same day apart", () => {
    const ids = assignExternalIds([tx(), tx()]).map((r) => r.externalId);
    expect(new Set(ids).size).toBe(2);
  });

  it("reproduces the same ids for a re-exported overlapping file", () => {
    const first = assignExternalIds([tx(), tx(), tx({ amount: 3000 })]);
    const second = assignExternalIds([tx({ date: "2026-03-16" }), tx(), tx(), tx({ amount: 3000 })]);
    expect(second.slice(1).map((r) => r.externalId)).toEqual(first.map((r) => r.externalId));
  });

  it("distinguishes installments of the same purchase", () => {
    const [a, b] = assignExternalIds([
      tx({ description: "TICKETMASTER", installment: { number: 1, total: 8 } }),
      tx({ description: "TICKETMASTER", installment: { number: 2, total: 8 } }),
    ]);
    expect(a?.externalId).not.toBe(b?.externalId);
  });

  it("changes when any field changes", () => {
    const base = assignExternalIds([tx()])[0]?.externalId;
    for (const variant of [tx({ date: "2026-03-18" }), tx({ amount: -3001 }), tx({ description: "Pix" })]) {
      expect(assignExternalIds([variant])[0]?.externalId).not.toBe(base);
    }
  });

  it("keeps source ids and disambiguates repeats", () => {
    const ids = assignExternalIds([
      tx({ externalId: "abc" }),
      tx({ externalId: "abc" }),
      tx({ externalId: "xyz" }),
    ]).map((r) => r.externalId);
    expect(ids).toEqual(["abc", "abc#1", "xyz"]);
  });
});
