import { describe, expect, it } from "vitest";
import { maskMoney } from "./privacy";

describe("maskMoney", () => {
  it("hides the size of the number", () => {
    expect(maskMoney(150, "brl")).toBe(maskMoney(15_000_000, "brl"));
  });

  it.each([
    [123456, "brl", "R$ •••••"],
    [-123456, "brl", "-R$ •••••"],
    [0, "brl", "R$ •••••"],
    [-0, "brl", "R$ •••••"],
    [-123456, "reais", "-•••••"],
    [-40, "reais", "•••••"],
    [-123456, "amount", "-•••••"],
  ] as const)("%d (%s) → %s", (cents, format, expected) => {
    expect(maskMoney(cents, format)).toBe(expected);
  });
});
