import { describe, expect, it } from "vitest";
import { goalInputSchema, savingsInputSchema } from "./schema";

const id = "2b1c8c7e-6f6a-4c1e-9f3a-1d2e3f4a5b6c";

describe("goalInputSchema", () => {
  it("parses the monthly amount from a pt-BR money string into cents", () => {
    expect(goalInputSchema.parse({ categoryId: id, kind: "cap", amount: " 1.200,50 " })).toEqual({
      categoryId: id,
      kind: "cap",
      amount: 120050,
    });
  });

  it.each(["", "0", "-10", "abc", "1,234"])("rejects amount %j", (amount) => {
    expect(goalInputSchema.safeParse({ categoryId: id, kind: "target", amount }).success).toBe(false);
  });

  it("requires a category and a known kind", () => {
    expect(goalInputSchema.safeParse({ categoryId: "", kind: "cap", amount: "10" }).success).toBe(false);
    expect(goalInputSchema.safeParse({ categoryId: id, kind: "max", amount: "10" }).success).toBe(false);
  });
});

describe("savingsInputSchema", () => {
  it("parses target and saved amounts and the target month", () => {
    expect(
      savingsInputSchema.parse({ name: " Viagem ", targetAmount: "10.000", targetMonth: "2027-12", savedAmount: "0" }),
    ).toEqual({ name: "Viagem", targetAmount: 1000000, targetMonth: "2027-12", savedAmount: 0 });
  });

  it("rejects a zero target and an invalid month", () => {
    const base = { name: "X", targetAmount: "100", targetMonth: "2027-12", savedAmount: "0" };
    expect(savingsInputSchema.safeParse({ ...base, targetAmount: "0" }).success).toBe(false);
    expect(savingsInputSchema.safeParse({ ...base, targetMonth: "2027-13" }).success).toBe(false);
    expect(savingsInputSchema.safeParse({ ...base, savedAmount: "-1" }).success).toBe(false);
  });

  it("takes an empty month as no deadline", () => {
    const base = { name: "Reserva", targetAmount: "30.000", targetMonth: "", savedAmount: "0" };
    expect(savingsInputSchema.parse(base).targetMonth).toBeNull();
  });
});
