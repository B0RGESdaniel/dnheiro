import { describe, expect, it } from "vitest";
import { amountMatches, currentStatus, duePeriods, expectedDate, nearestPeriod, type Schedule } from "./schedule";

const monthly = (overrides: Partial<Schedule> = {}): Schedule => ({
  cadence: "monthly",
  day: 5,
  month: null,
  windowDays: 2,
  startDate: "2026-08-05",
  endedAt: null,
  ...overrides,
});

describe("expectedDate", () => {
  it("clamps day 31 to the month's last day", () => {
    expect(expectedDate(monthly({ day: 31 }), "2026-02")).toBe("2026-02-28");
    expect(expectedDate(monthly({ day: 31 }), "2026-11")).toBe("2026-11-30");
  });

  it("uses the month of yearly expenses", () => {
    expect(expectedDate({ cadence: "yearly", day: 10, month: 3 }, "2027")).toBe("2027-03-10");
  });
});

describe("duePeriods", () => {
  it("lists periods from the start until the one open today", () => {
    expect(duePeriods(monthly(), "2026-11-02")).toEqual(["2026-08", "2026-09", "2026-10"]);
    // Nov 3 is inside the ±2 window of Nov 5: November is open.
    expect(duePeriods(monthly(), "2026-11-03")).toEqual(["2026-08", "2026-09", "2026-10", "2026-11"]);
  });

  it("skips a first period whose window ended before the start", () => {
    expect(duePeriods(monthly({ startDate: "2026-08-20" }), "2026-09-10")).toEqual(["2026-09"]);
  });

  it("stops at the end date", () => {
    expect(duePeriods(monthly({ endedAt: "2026-09-30" }), "2026-11-24")).toEqual(["2026-08", "2026-09"]);
  });

  it("handles yearly expenses", () => {
    const yearly = monthly({ cadence: "yearly", month: 3, day: 10, startDate: "2025-03-10" });
    expect(duePeriods(yearly, "2026-11-24")).toEqual(["2025", "2026"]);
  });
});

describe("nearestPeriod", () => {
  it("assigns an early or late payment to the closest expected date", () => {
    const endOfMonth = monthly({ day: 30 });
    expect(nearestPeriod(endOfMonth, "2026-12-01")).toBe("2026-11");
    expect(nearestPeriod(monthly(), "2026-11-04")).toBe("2026-11");
  });
});

describe("currentStatus", () => {
  it.each([
    ["2026-11-01", "upcoming"],
    ["2026-11-07", "due"],
    ["2026-11-08", "late"],
  ])("on %s → %s", (today, kind) => {
    expect(currentStatus(monthly(), today, null).kind).toBe(kind);
  });

  it("is paid when the period has an occurrence", () => {
    expect(currentStatus(monthly(), "2026-11-08", { date: "2026-11-05", amount: -1500 })).toEqual({
      kind: "paid",
      date: "2026-11-05",
      amount: -1500,
    });
  });

  it("is ended after the end date", () => {
    expect(currentStatus(monthly({ endedAt: "2026-10-31" }), "2026-11-24", null).kind).toBe("ended");
  });
});

describe("amountMatches", () => {
  it("compares absolute values within the tolerance", () => {
    expect(amountMatches(-1500, 1500, 0)).toBe(true);
    expect(amountMatches(-1501, 1500, 0)).toBe(false);
    expect(amountMatches(-11000, 10000, 10)).toBe(true);
    expect(amountMatches(-11001, 10000, 10)).toBe(false);
  });
});
