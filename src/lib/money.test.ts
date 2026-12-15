import { describe, expect, it } from "vitest";
import { formatBRL, formatReais, parseMoney } from "./money";

describe("parseMoney", () => {
  it.each([
    ["12,90", ",", 1290],
    ["- 12,90", ",", -1290],
    ["1.234,56", ",", 123456],
    ["R$ 10,00", ",", 1000],
    ["(5,00)", ",", -500],
    ["3", ",", 300],
    ["0,5", ",", 50],
    ["-2715.44", ".", -271544],
    ["169.99", ".", 16999],
    ["0.01", ".", 1],
    ["0.00", ".", 0],
    ["-0.00", ".", 0],
    ["1,234.56", ".", 123456],
  ] as const)("%s (%s) → %d", (input, decimal, expected) => {
    expect(parseMoney(input, decimal)).toBe(expected);
  });

  it("does not suffer float rounding", () => {
    expect(parseMoney("0,29", ",")).toBe(29);
    expect(parseMoney("1.005,07", ",")).toBe(100507);
  });

  it.each(["", "abc", "1,234", "12,345,6", "1,2,3"])("rejects %j", (input) => {
    expect(() => parseMoney(input, ",")).toThrow();
  });
});

describe("formatBRL", () => {
  it("formats cents as BRL", () => {
    expect(formatBRL(123456).replace(/\s/g, " ")).toBe("R$ 1.234,56");
    expect(formatBRL(-1290).replace(/\s/g, " ")).toBe("-R$ 12,90");
    expect(formatBRL(-0).replace(/\s/g, " ")).toBe("R$ 0,00");
  });
});

describe("formatReais", () => {
  it("rounds to whole reais", () => {
    expect(formatReais(184230)).toBe("1.842");
  });
  it("never shows -0 for a small negative amount", () => {
    expect(formatReais(-30)).toBe("0");
    expect(formatReais(-0)).toBe("0");
  });
});
