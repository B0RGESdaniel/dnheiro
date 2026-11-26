import { describe, expect, it } from "vitest";
import { parseCdi } from "./bcb";

describe("parseCdi", () => {
  it("reads the latest value in basis points", () => {
    expect(parseCdi([{ data: "24/11/2026", valor: "13.60" }, { data: "25/11/2026", valor: "13.65" }])).toEqual({
      date: "2026-11-25",
      annualBp: 1365,
    });
  });

  it("rejects anything else", () => {
    expect(parseCdi([])).toBeNull();
    expect(parseCdi({ erro: "x" })).toBeNull();
    expect(parseCdi([{ data: "25/11/2026", valor: "abc" }])).toBeNull();
    expect(parseCdi([{ data: "2026-11-25", valor: "13.65" }])).toBeNull();
  });
});
