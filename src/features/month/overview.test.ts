import { describe, expect, it } from "vitest";
import { nextOnDayOfMonth } from "./overview";

describe("nextOnDayOfMonth", () => {
  it.each([
    ["2026-11-24", 4, "2026-12-04"],
    ["2026-11-04", 4, "2026-11-04"],
    ["2026-11-03", 4, "2026-11-04"],
    ["2026-12-20", 4, "2027-01-04"],
    ["2027-02-01", 31, "2027-02-28"],
  ])("%s, day %d → %s", (today, day, expected) => {
    expect(nextOnDayOfMonth(today, day)).toBe(expected);
  });
});
