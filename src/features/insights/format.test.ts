import { describe, expect, it } from "vitest";
import { formatPct } from "./format";

describe("formatPct", () => {
  it("keeps one decimal under 10%", () => {
    expect(formatPct(4.83)).toBe("4,8%");
    expect(formatPct(5)).toBe("5%");
    expect(formatPct(-3.27)).toBe("-3,3%");
  });
  it("rounds to whole from 10%", () => {
    expect(formatPct(27.4)).toBe("27%");
    expect(formatPct(9.96)).toBe("10%");
    expect(formatPct(150.6)).toBe("151%");
  });
  it("never shows -0%", () => {
    expect(formatPct(-0.01)).toBe("0%");
  });
});
