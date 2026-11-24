import { describe, expect, it } from "vitest";
import type { Schedule } from "./schedule";
import { summarizeRecurring, type RecurringLike } from "./summary";

const base: Schedule = { cadence: "monthly", day: 5, month: null, windowDays: 2, startDate: "2026-01-01", endedAt: null };
const item = (overrides: Partial<RecurringLike>): RecurringLike => ({ ...base, expectedAmount: 1000, occurrences: [], ...overrides });

describe("summarizeRecurring", () => {
  it("totals active monthly expenses, what is still due, and yearly ones apart", () => {
    const o = summarizeRecurring(
      [
        item({ expectedAmount: 1500, occurrences: [{ date: "2026-11-05", amount: -1500, period: "2026-11" }] }),
        item({ expectedAmount: 5590, day: 28 }),
        item({ expectedAmount: 12000, day: 1 }),
        item({ expectedAmount: 999, endedAt: "2026-10-01" }),
        item({ cadence: "yearly", month: 3, expectedAmount: 19900 }),
      ],
      "2026-11-24",
    );
    expect(o).toMatchObject({
      monthlyTotal: 19090,
      monthlyCount: 3,
      stillDue: 17590,
      lateCount: 1,
      yearlyTotal: 19900,
      yearlyCount: 1,
    });
    expect(o.items.map((i) => i.status.kind)).toEqual(["paid", "upcoming", "late", "ended", "late"]);
  });
});
