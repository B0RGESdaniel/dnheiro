import { describe, expect, it } from "vitest";
import { categoryBar, dayToDay, nextOnDayOfMonth } from "./overview";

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

describe("dayToDay", () => {
  const base = { salarySet: true, received: 0, carry: 0, income: 500000, fixed: 100000, target: 300000, spent: 0, saved: 0 };

  it("asks for the salary when none is set and nothing came in", () => {
    expect(dayToDay({ ...base, salarySet: false, income: 0 }).state).toEqual({ kind: "no-income" });
  });

  it("uses what came in when no salary is set", () => {
    expect(dayToDay({ ...base, salarySet: false, received: 500000, spent: 50000 }).state).toEqual({ kind: "within", left: 250000, budget: 300000 });
  });

  it("counts the day-to-day against the target, with what fits to set aside beside it", () => {
    const result = dayToDay({ ...base, spent: 120000 });
    expect(result.state).toEqual({ kind: "within", left: 180000, budget: 300000 });
    expect(result.fits).toBe(100000);
    expect(result.overSaved).toBe(0);
  });

  it("does not turn saving past what fits into spending past the budget (Nov/2026)", () => {
    // Vindo de 888,14 + renda 2.834,51 − fixos 1.047,26; alvo 2.580; gastou 2.223,14 e aplicou 1.795,67.
    const result = dayToDay({ ...base, carry: 88814, income: 283451, fixed: 104726, target: 258000, spent: 222314, saved: 179567 });
    expect(result.state).toEqual({ kind: "within", left: 35686, budget: 258000 });
    expect(result.fits).toBe(9539);
    expect(result.overSaved).toBe(170028);
    expect(result.closes).toBe(-134342);
  });

  it("caps the budget at what the month has when that is below the target", () => {
    const result = dayToDay({ ...base, income: 300000, spent: 50000 });
    expect(result.state).toEqual({ kind: "short", left: 150000, budget: 200000, missing: 100000 });
    expect(result.fits).toBe(0);
  });

  it("reports how far past the budget the month is", () => {
    expect(dayToDay({ ...base, spent: 323000 }).state).toEqual({ kind: "over", over: 23000, budget: 300000 });
  });

  it("flags fixed items taking more than the month has", () => {
    expect(dayToDay({ ...base, carry: -50000, income: 120000, fixed: 140000 }).state).toEqual({ kind: "overcommitted", short: 70000 });
  });

  it("is within at exactly zero left", () => {
    expect(dayToDay({ ...base, spent: 300000 }).state.kind).toBe("within");
  });

  it("a withdrawal adds to what the month closes with", () => {
    expect(dayToDay({ ...base, saved: -40000 }).closes).toBe(440000);
  });
});

describe("categoryBar", () => {
  it("fills against the cap and flags spending past it", () => {
    expect(categoryBar({ spent: 25000, cap: 50000, average: 40000 }, 99999)).toEqual({ fill: 50, tick: null, over: false });
    expect(categoryBar({ spent: 60000, cap: 50000, average: 0 }, 99999)).toEqual({ fill: 100, tick: null, over: true });
  });

  it("marks the average with headroom while the month is below it", () => {
    expect(categoryBar({ spent: 40000, cap: null, average: 80000 }, 99999)).toEqual({ fill: 40, tick: 80, over: false });
  });

  it("runs past the average when the month spent more than usual, without flagging it", () => {
    expect(categoryBar({ spent: 20000, cap: null, average: 10000 }, 99999)).toEqual({ fill: 100, tick: 50, over: false });
  });

  it("falls back to the biggest spending shown without a cap or an average", () => {
    expect(categoryBar({ spent: 5000, cap: null, average: 0 }, 20000)).toEqual({ fill: 25, tick: null, over: false });
  });
});
