import { describe, expect, it } from "vitest";
import { committedByCategory, goalProgress, type CommittedRecurring } from "./progress";

describe("goalProgress", () => {
  const cap = { kind: "cap" as const, amount: 80000 };

  it("measures a cap by the category's net spending, refunds included", () => {
    expect(goalProgress(cap, -50000 + 5000)).toEqual({
      kind: "cap",
      amount: 80000,
      actual: 45000,
      committed: 0,
      status: "ok",
      remaining: 35000,
    });
  });

  it.each([
    [-81000, 0, "over"],
    [-60000, 30000, "will-exceed"],
    [-60000, 4000, "near"],
    [-80000, 0, "near"],
    [-10000, 0, "ok"],
    [2000, 0, "ok"],
  ])("cap with net %i and %i committed is %s", (net, committed, status) => {
    expect(goalProgress(cap, net, committed).status).toBe(status);
  });

  it("measures an income target by the net brought in, without committed amounts", () => {
    const target = { kind: "target" as const, amount: 100000 };
    expect(goalProgress(target, 40000, 999)).toMatchObject({ actual: 40000, committed: 0, status: "pending", remaining: 60000 });
    expect(goalProgress(target, 120000)).toMatchObject({ status: "reached", remaining: 0 });
    expect(goalProgress(target, -5000)).toMatchObject({ actual: 0, status: "pending" });
  });
});

describe("committedByCategory", () => {
  const fixed = (overrides: Partial<CommittedRecurring>): CommittedRecurring => ({
    cadence: "monthly",
    day: 10,
    month: null,
    windowDays: 2,
    startDate: "2026-01-01",
    endedAt: null,
    direction: "out",
    expectedAmount: 5590,
    categoryId: "streaming",
    settledPeriods: new Set(),
    ...overrides,
  });

  it("sums installments falling in the month and fixed expenses not paid yet", () => {
    const totals = committedByCategory({
      month: "2026-12",
      installments: [
        { categoryId: "shopping", amount: 14588, upcoming: [{ number: 2, date: "2026-12-17" }, { number: 3, date: "2027-01-17" }] },
        { categoryId: "shopping", amount: 1000, upcoming: [{ number: 5, date: "2026-12-01" }] },
        { categoryId: null, amount: 999, upcoming: [{ number: 2, date: "2026-12-05" }] },
      ],
      recurring: [
        fixed({}),
        fixed({ categoryId: "streaming", expectedAmount: 1990, settledPeriods: new Set(["2026-12"]) }),
        fixed({ direction: "in", categoryId: "salary" }),
        fixed({ cadence: "yearly", month: 12, day: 20, expectedAmount: 19900, categoryId: "shopping" }),
        fixed({ cadence: "yearly", month: 3, categoryId: "shopping" }),
        fixed({ endedAt: "2026-11-30", categoryId: "gym" }),
        fixed({ startDate: "2026-12-15", categoryId: "gym" }),
      ],
    });
    expect(Object.fromEntries(totals)).toEqual({
      shopping: { installments: 15588, fixed: 19900 },
      streaming: { installments: 0, fixed: 5590 },
    });
  });
});
