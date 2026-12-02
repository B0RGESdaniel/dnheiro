import { describe, expect, it } from "vitest";
import { recurringOverview, timeline, yearTotals, type RecurringLike } from "./overview";

const item = (id: string, overrides: Partial<RecurringLike> = {}): RecurringLike => ({
  id,
  cadence: "monthly",
  day: 5,
  month: null,
  windowDays: 2,
  startDate: "2026-01-01",
  endedAt: null,
  expectedAmount: 1000,
  charges: [{ id: `${id}-c`, expectedAmount: 1000 }],
  occurrences: [],
  ...overrides,
});
const paid = (id: string, date: string, amount = -1000, chargeId = `${id}-c`) => ({ date, amount, period: date.slice(0, 7), chargeId });
const none = new Map<string, string[]>();

describe("recurringOverview", () => {
  it("splits this month, late, future and ended, with this month's totals", () => {
    const o = recurringOverview(
      [
        item("paid", { occurrences: [paid("paid", "2026-12-05")] }),
        item("soon", { day: 20, expectedAmount: 2000 }),
        item("late", { day: 1 }),
        item("gone", { endedAt: "2026-10-01" }),
        item("ipva", { cadence: "yearly", month: 3, expectedAmount: 50000 }),
      ],
      [{ expenseId: "late", chargeId: "late-c", period: "2026-12", expected: "2026-12-01" }],
      none,
      "2026-12-10",
    );
    expect(o.late.map((l) => [l.item.id, l.period, l.amount])).toEqual([["late", "2026-12", 1000]]);
    expect(o.thisMonth.map((e) => [e.item.id, e.status.kind])).toEqual([
      ["paid", "paid"],
      ["soon", "upcoming"],
    ]);
    expect(o.future).toEqual([{ item: expect.objectContaining({ id: "ipva" }), next: "2027-03-05" }]);
    expect(o.ended.map((i) => i.id)).toEqual(["gone"]);
    expect(o).toMatchObject({ expected: 3000, paid: 1000, remaining: 2000, lateAmount: 1000 });
  });

  it("keeps a past late period apart from this month's", () => {
    const o = recurringOverview(
      [item("a")],
      [{ expenseId: "a", chargeId: "a-c", period: "2026-11", expected: "2026-11-05" }],
      none,
      "2026-12-02",
    );
    expect(o.late.map((l) => l.period)).toEqual(["2026-11"]);
    expect(o.thisMonth.map((e) => e.status.kind)).toEqual(["upcoming"]);
  });

  it("adds up the missing charges of one period", () => {
    const claude = item("cl", { expectedAmount: 1405, charges: [{ id: "price", expectedAmount: 1000 }, { id: "tax", expectedAmount: 405 }] });
    const o = recurringOverview(
      [claude],
      [
        { expenseId: "cl", chargeId: "price", period: "2026-11", expected: "2026-11-05" },
        { expenseId: "cl", chargeId: "tax", period: "2026-11", expected: "2026-11-05" },
      ],
      none,
      "2026-12-02",
    );
    expect(o.late).toHaveLength(1);
    expect(o.late[0]?.amount).toBe(1405);
    expect(o.late[0]?.charges.map((c) => c.id)).toEqual(["price", "tax"]);
  });

  it("is paid only once every charge of the period is", () => {
    const two = (occurrences: RecurringLike["occurrences"]) =>
      item("cl", { day: 1, expectedAmount: 1405, charges: [{ id: "price", expectedAmount: 1000 }, { id: "tax", expectedAmount: 405 }], occurrences });
    const half = recurringOverview([two([paid("cl", "2026-12-01", -1000, "price")])], [], none, "2026-12-10");
    expect(half.thisMonth[0]?.status.kind).toBe("late");
    expect(half.remaining).toBe(1405);
    const both = recurringOverview([two([paid("cl", "2026-12-01", -1000, "price"), paid("cl", "2026-12-02", -405, "tax")])], [], none, "2026-12-10");
    expect(both.thisMonth[0]?.status).toEqual({ kind: "paid", date: "2026-12-02", amount: -1405 });
    expect(both.paid).toBe(1405);
  });

  it("leaves a skipped month out of the totals", () => {
    const o = recurringOverview([item("a")], [], new Map([["a", ["2026-12"]]]), "2026-12-10");
    expect(o.thisMonth[0]?.status).toEqual({ kind: "skipped" });
    expect(o).toMatchObject({ expected: 0, remaining: 0 });
  });

  it("puts a yearly item already paid this year on next year's date", () => {
    const o = recurringOverview([item("y", { cadence: "yearly", month: 3, occurrences: [{ ...paid("y", "2026-03-05"), period: "2026" }] })], [], none, "2026-12-10");
    expect(o.future[0]?.next).toBe("2027-03-05");
  });
});

describe("timeline", () => {
  it("marks each period from the start to two ahead", () => {
    const a = item("a", { startDate: "2026-08-05", occurrences: [paid("a", "2026-08-05"), paid("a", "2026-10-06")] });
    expect(timeline(a, new Set(["2026-11"]), ["2026-09"], "2026-12-02")).toEqual([
      { period: "2026-08", state: "paid" },
      { period: "2026-09", state: "skipped" },
      { period: "2026-10", state: "paid" },
      { period: "2026-11", state: "late" },
      { period: "2026-12", state: "current" },
      { period: "2027-01", state: "future" },
      { period: "2027-02", state: "future" },
    ]);
  });

  it("shows only the last year of a long history and stops at the end", () => {
    const old = item("a", { startDate: "2020-01-05" });
    expect(timeline(old, new Set(), [], "2026-12-02")[0]?.period).toBe("2026-01");
    const ended = item("a", { startDate: "2026-10-05", endedAt: "2026-11-30" });
    expect(timeline(ended, new Set(), [], "2026-12-02").map((p) => p.period)).toEqual(["2026-10", "2026-11"]);
  });
});

describe("yearTotals", () => {
  it("sums each year's occurrences and counts its periods", () => {
    expect(
      yearTotals([paid("a", "2025-12-05"), paid("a", "2026-01-05"), paid("a", "2026-02-05", -1000, "x"), paid("a", "2026-02-05", -405, "y")]),
    ).toEqual([
      { year: "2026", amount: 2405, periods: 2 },
      { year: "2025", amount: 1000, periods: 1 },
    ]);
  });
});
