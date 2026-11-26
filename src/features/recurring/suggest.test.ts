import { describe, expect, it } from "vitest";
import { draftFromOccurrences } from "./suggest";

const occ = (date: string, amount: number, normalizedDescription: string, accountId = "nubank") => ({
  date,
  amount,
  normalizedDescription,
  accountId,
});

describe("draftFromOccurrences", () => {
  it("prefills a monthly subscription from its charges", () => {
    expect(
      draftFromOccurrences([
        occ("2026-10-08", -5590, "NETFLIX.COM"),
        occ("2026-09-08", -5590, "NETFLIX.COM"),
        occ("2026-11-08", -5590, "NETFLIX.COM"),
      ]),
    ).toEqual({
      name: "NETFLIX.COM",
      accountId: "nubank",
      direction: "out",
      charges: [{ matchType: "contains", pattern: "NETFLIX.COM", expectedAmount: 5590, tolerancePct: 0 }],
      cadence: "monthly",
      day: 8,
      month: null,
      startDate: "2026-09-08",
    });
  });

  it("drops store numbers and sets a tolerance for varying bills", () => {
    const draft = draftFromOccurrences([
      occ("2026-09-10", -10000, "LIGHT SA 123", "c6"),
      occ("2026-10-11", -12000, "LIGHT SA 456", "nubank"),
    ]);
    expect(draft).toMatchObject({ accountId: null, charges: [{ pattern: "LIGHT SA", expectedAmount: 11000, tolerancePct: 10 }] });
  });

  it("detects yearly expenses", () => {
    expect(draftFromOccurrences([occ("2025-03-10", -19900, "AMAZON PRIME"), occ("2026-03-11", -19900, "AMAZON PRIME")]))
      .toMatchObject({ cadence: "yearly", month: 3 });
  });

  it("drafts a fixed income from inflows", () => {
    expect(draftFromOccurrences([occ("2026-10-05", 500000, "SALARIO"), occ("2026-11-05", 500000, "SALARIO")]))
      .toMatchObject({ direction: "in", charges: [{ expectedAmount: 500000 }] });
  });

  it("drafts one charge per occurrence of the month, biggest first", () => {
    const claude = "ANTHROPIC* CLAUDE SUB SAN FRANCISCO USA";
    const draft = draftFromOccurrences([
      occ("2026-10-18", -405, claude),
      occ("2026-10-18", -11532, claude),
      occ("2026-11-18", -11574, claude),
      occ("2026-11-18", -405, claude),
    ]);
    expect(draft).toMatchObject({ cadence: "monthly", day: 18 });
    expect(draft.charges.map((c) => [c.expectedAmount, c.tolerancePct])).toEqual([
      [11553, 1],
      [405, 0],
    ]);
  });
});
