import { describe, expect, it } from "vitest";
import { recurringFormSchema, toRecurringFormValues, type RecurringInput } from "./schema";

const input: RecurringInput = {
  name: "Netflix",
  kind: "subscription",
  accountId: null,
  direction: "out",
  charges: [{ id: null, matchType: "contains", pattern: "NETFLIX", expectedAmount: 5590, tolerancePct: 0 }],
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
    const form = toRecurringFormValues(input);
    const values = { ...form, charges: [{ ...form.charges[0]!, expectedAmount: "1.234,50" }], accountId: "" };
    const parsed = recurringFormSchema.parse(values);
    expect(parsed).toMatchObject({ accountId: null });
    expect(parsed.charges[0]?.expectedAmount).toBe(123450);
  });

  it("keeps the month only for yearly ones", () => {
    const values = toRecurringFormValues({ ...input, cadence: "yearly", month: 3 });
    expect(recurringFormSchema.parse(values).month).toBe(3);
    expect(recurringFormSchema.parse({ ...values, cadence: "monthly" }).month).toBeNull();
  });

  it("keeps the ids of existing charges, and none for new ones", () => {
    const id = "6abe3250-2c87-4186-af6b-aefa0bba2a68";
    const two = { ...input, charges: [{ ...input.charges[0]!, id }, { ...input.charges[0]!, expectedAmount: 405 }] };
    expect(recurringFormSchema.parse(toRecurringFormValues(two)).charges.map((c) => c.id)).toEqual([id, null]);
  });

  it.each([
    [{ day: "" }, ["day"]],
    [{ day: "40" }, ["day"]],
    [{ charges: [] }, ["charges"]],
  ])("reports %j on its field", (override, path) => {
    const result = recurringFormSchema.safeParse({ ...toRecurringFormValues(input), ...override });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(path);
  });

  it.each([
    [{ expectedAmount: "abc" }, "expectedAmount"],
    [{ matchType: "regex" as const, pattern: "([" }, "pattern"],
  ])("reports a charge's %j on the charge's field", (override, field) => {
    const form = toRecurringFormValues(input);
    const result = recurringFormSchema.safeParse({ ...form, charges: [{ ...form.charges[0]!, ...override }] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["charges", 0, field]);
  });
});
