import { describe, expect, it } from "vitest";
import { monthPlan, monthSaved } from "./plan";

describe("monthPlan", () => {
  it("income → fixed → save → free, and spending takes from free", () => {
    expect(
      monthPlan({
        expectedIncome: 300000,
        receivedIncome: 0,
        fixed: [{ expected: 35000, actual: 0 }],
        save: 90000,
        spent: 98000,
      }),
    ).toEqual({ income: 300000, fixed: 35000, save: 90000, free: 175000, spent: 98000, left: 77000 });
  });

  it("uses what came in when it beats the expected income", () => {
    expect(monthPlan({ expectedIncome: 300000, receivedIncome: 320000, fixed: [], save: 0, spent: 0 }).income).toBe(320000);
    expect(monthPlan({ expectedIncome: 300000, receivedIncome: 100000, fixed: [], save: 0, spent: 0 }).income).toBe(300000);
  });

  it("counts a charged fixed item once, at the larger of estimate and charge", () => {
    const plan = monthPlan({
      expectedIncome: 100000,
      receivedIncome: 0,
      fixed: [
        { expected: 5000, actual: 5490 },
        { expected: 12000, actual: 11000 },
        { expected: 2000, actual: 0 },
      ],
      save: 0,
      spent: 0,
    });
    expect(plan.fixed).toBe(5490 + 12000 + 2000);
  });

  it("goes negative when spending passes what was free", () => {
    expect(monthPlan({ expectedIncome: 100000, receivedIncome: 0, fixed: [], save: 60000, spent: 50000 }).left).toBe(-10000);
  });
});

describe("monthSaved", () => {
  it("is inflows minus outflows, without transfers or what a fund paid", () => {
    expect(
      monthSaved([
        { amount: 300000, isTransfer: false, paidByFundId: null },
        { amount: -80000, isTransfer: false, paidByFundId: null },
        { amount: -50000, isTransfer: true, paidByFundId: null },
        { amount: -120000, isTransfer: false, paidByFundId: "trip" },
      ]),
    ).toBe(220000);
  });
});
