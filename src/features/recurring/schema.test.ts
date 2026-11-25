import { describe, expect, it } from "vitest";
import { recurringFormSchema, toRecurringFormValues, type RecurringInput } from "./schema";

const input: RecurringInput = {
  name: "Netflix",
  matchType: "contains",
  pattern: "NETFLIX",
  accountId: null,
  direction: "out",
  expectedAmount: 5590,
  tolerancePct: 0,
  cadence: "monthly",
  day: 10,
  month: null,
  windowDays: 2,
  categoryId: null,
  startDate: "2026-09-01",
};

describe("recurringFormSchema", () => {
  it("round-trips an input through the form's text fields", () => {
    expect(recurringFormSchema.parse(toRecurringFormValues(input))).toEqual(input);
  });

  it("reads reais as cents and empty selects as null", () => {
    const values = { ...toRecurringFormValues(input), expectedAmount: "1.234,50", accountId: "" };
    expect(recurringFormSchema.parse(values)).toMatchObject({ expectedAmount: 123450, accountId: null });
  });

  it("keeps the month only for yearly ones", () => {
    const values = toRecurringFormValues({ ...input, cadence: "yearly", month: 3 });
    expect(recurringFormSchema.parse(values).month).toBe(3);
    expect(recurringFormSchema.parse({ ...values, cadence: "monthly" }).month).toBeNull();
  });

  it.each([
    [{ expectedAmount: "abc" }, "expectedAmount"],
    [{ day: "" }, "day"],
    [{ day: "40" }, "day"],
    [{ matchType: "regex" as const, pattern: "([" }, "pattern"],
  ])("reports %j on its field", (override, field) => {
    const result = recurringFormSchema.safeParse({ ...toRecurringFormValues(input), ...override });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([field]);
  });
});
