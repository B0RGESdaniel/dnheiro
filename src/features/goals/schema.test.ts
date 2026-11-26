import { describe, expect, it } from "vitest";
import { savingsInputSchema } from "./schema";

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
