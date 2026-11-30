import { describe, expect, it } from "vitest";
import { matchPaychecks, monthIncome } from "./income";
import type { Paycheck } from "./payroll";

const salary: Paycheck = { kind: "salary", date: "2026-09-01", amount: 386868, vacationId: null };
const vacation: Paycheck = { kind: "vacation", date: "2026-09-30", amount: 345119, vacationId: "oct" };

describe("matchPaychecks", () => {
  it("pairs deposits with paychecks in date order", () => {
    const { paychecks, unexpected } = matchPaychecks([vacation, salary], [{ date: "2026-09-01", amount: 386868 }]);
    expect(paychecks.map((p) => [p.kind, p.deposit?.amount ?? null])).toEqual([
      ["salary", 386868],
      ["vacation", null],
    ]);
    expect(unexpected).toEqual([]);
  });

  it("leaves extra deposits over", () => {
    const { unexpected } = matchPaychecks([salary], [
      { date: "2026-09-20", amount: 50000 },
      { date: "2026-09-01", amount: 386868 },
    ]);
    expect(unexpected).toEqual([{ date: "2026-09-20", amount: 50000 }]);
  });
});

describe("monthIncome", () => {
  const { paychecks } = matchPaychecks([salary, vacation], [{ date: "2026-09-01", amount: 380000 }]);

  it("adds the paychecks still to come to what was received", () => {
    expect(monthIncome({ month: "2026-09", current: "2026-09", received: 380000 + 59300, paychecks })).toEqual({
      income: 380000 + 59300 + 345119,
      pending: 345119,
    });
  });

  it("counts only what came in for a past month", () => {
    expect(monthIncome({ month: "2026-09", current: "2026-10", received: 380000, paychecks })).toEqual({ income: 380000, pending: 0 });
  });
});
