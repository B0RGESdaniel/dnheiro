import { describe, expect, it } from "vitest";
import { accountInputSchema } from "./schema";

describe("accountInputSchema", () => {
  it("accepts a checking account without card days", () => {
    const parsed = accountInputSchema.parse({ type: "checking", name: " Nubank corrente ", institution: "Nubank" });
    expect(parsed).toEqual({ type: "checking", name: "Nubank corrente", institution: "Nubank" });
  });

  it("drops card days sent for a checking account", () => {
    const parsed = accountInputSchema.parse({ type: "checking", name: "C6", institution: "C6 Bank", closingDay: "3" });
    expect(parsed).not.toHaveProperty("closingDay");
  });

  it("requires closing and due days for a card, coercing form strings", () => {
    const parsed = accountInputSchema.parse({
      type: "credit",
      name: "Cartão C6",
      institution: "C6 Bank",
      closingDay: "3",
      dueDay: "10",
    });
    expect(parsed).toMatchObject({ closingDay: 3, dueDay: 10 });
  });

  it.each([
    [{}],
    [{ closingDay: "0", dueDay: "10" }],
    [{ closingDay: "3", dueDay: "32" }],
    [{ closingDay: "3.5", dueDay: "10" }],
  ])("rejects invalid card days %j", (days) => {
    const result = accountInputSchema.safeParse({ type: "credit", name: "X", institution: "Y", ...days });
    expect(result.success).toBe(false);
  });

  it("rejects blank names and unknown types", () => {
    expect(accountInputSchema.safeParse({ type: "checking", name: "  ", institution: "Y" }).success).toBe(false);
    expect(accountInputSchema.safeParse({ type: "savings", name: "X", institution: "Y" }).success).toBe(false);
  });
});
