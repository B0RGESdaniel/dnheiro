import { describe, expect, it } from "vitest";
import { textOn } from "./palette";

describe("textOn", () => {
  it("puts white on dark fills", () => {
    expect(textOn("#7c3aed")).toBe("white");
    expect(textOn("#0d0d0d")).toBe("white");
  });

  it("puts black on light fills", () => {
    expect(textOn("#fcd34d")).toBe("black");
    expect(textOn("#86efac")).toBe("black");
  });

  it("falls back to white on anything but a 6-digit hex", () => {
    expect(textOn("var(--primary)")).toBe("white");
  });
});
