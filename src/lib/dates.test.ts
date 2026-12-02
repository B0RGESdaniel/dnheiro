import { describe, expect, it } from "vitest";
import {
  addMonths,
  currentYearMonth,
  formatAgo,
  formatIsoDate,
  formatYearMonth,
  monthRange,
  parseDmy,
  parseIsoDate,
  monthsBetween,
  shiftYearMonth,
  todayInSaoPaulo,
} from "./dates";

describe("parseDmy", () => {
  it("converts dd/mm/yyyy to ISO", () => {
    expect(parseDmy("13/12/2025")).toBe("2025-12-13");
  });

  it.each(["31/02/2026", "2026-01-01", "1/2/2026", ""])("rejects %j", (v) => {
    expect(() => parseDmy(v)).toThrow();
  });
});

describe("parseIsoDate", () => {
  it("accepts valid ISO dates", () => {
    expect(parseIsoDate("2026-10-22")).toBe("2026-10-22");
  });

  it("rejects impossible dates", () => {
    expect(() => parseIsoDate("2026-02-30")).toThrow();
  });
});

describe("addMonths", () => {
  it.each([
    ["2025-11-30", 11, "2026-10-30"],
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-12-15", 1, "2027-01-15"],
    ["2026-03-31", -1, "2026-02-28"],
    ["2026-08-03", 0, "2026-08-03"],
  ] as const)("%s + %d → %s", (date, n, expected) => {
    expect(addMonths(date, n)).toBe(expected);
  });
});

describe("São Paulo clock", () => {
  it("uses São Paulo's calendar day, not UTC", () => {
    // 01:30 UTC on Dec 1st is still Nov 30th in São Paulo (UTC-3).
    const instant = new Date("2026-12-01T01:30:00Z");
    expect(todayInSaoPaulo(instant)).toBe("2026-11-30");
    expect(currentYearMonth(instant)).toBe("2026-11");
  });
});

describe("months", () => {
  it("builds a half-open range", () => {
    expect(monthRange("2026-12")).toEqual({ start: "2026-12-01", end: "2027-01-01" });
  });

  it("shifts across years", () => {
    expect(shiftYearMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftYearMonth("2026-12", 1)).toBe("2027-01");
    expect(monthsBetween("2026-11", "2027-02")).toBe(3);
    expect(monthsBetween("2026-11", "2026-10")).toBe(-1);
  });

  it("rejects invalid months", () => {
    expect(() => monthRange("2026-13")).toThrow();
  });

  it("formats labels in Portuguese", () => {
    expect(formatYearMonth("2026-11")).toBe("novembro de 2026");
    expect(formatIsoDate("2026-11-24")).toBe("24/11/2026");
  });
});

describe("formatAgo", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  it("counts minutes, hours and days", () => {
    expect(formatAgo(new Date("2026-12-02T11:59:40Z"), now)).toBe("agora");
    expect(formatAgo(new Date("2026-12-02T11:55:00Z"), now)).toBe("há 5 min");
    expect(formatAgo(new Date("2026-12-02T09:00:00Z"), now)).toBe("há 3 h");
    expect(formatAgo(new Date("2026-12-01T10:00:00Z"), now)).toBe("há 1 dia");
    expect(formatAgo(new Date("2026-11-30T10:00:00Z"), now)).toBe("há 2 dias");
  });
});
