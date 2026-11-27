import { describe, expect, it } from "vitest";
import { defaultYearConfig, salaryExtraEntries, vacationThird, type YearConfig } from "./extras";

const pick = (config: YearConfig, salary = 400000) =>
  salaryExtraEntries(salary, config).map(({ date, name, amount, status }) => [date, name, amount, status]);

describe("salaryExtraEntries", () => {
  it("defaults to the 13th in two halves on 30/11 and 20/12", () => {
    expect(pick(defaultYearConfig(2026))).toEqual([
      ["2026-11-30", "13º salário (1ª parcela)", 200000, "estimated"],
      ["2026-12-20", "13º salário (2ª parcela)", 200000, "estimated"],
    ]);
  });

  it("adds each vacation period's third two days before it starts", () => {
    const config: YearConfig = {
      vacation: { split: "10/20", periods: [{ start: "2026-05-04", days: 10 }, { start: "2026-09-01", days: 20 }] },
      thirteenth: defaultYearConfig(2026).thirteenth,
    };
    expect(pick(config).slice(0, 2)).toEqual([
      ["2026-05-02", "1/3 de férias (10 dias)", 44444, "estimated"],
      ["2026-08-30", "1/3 de férias (20 dias)", 88889, "estimated"],
    ]);
  });

  it("pays half the 13th with the vacation period that carries the advance, the rest over the installments", () => {
    const config: YearConfig = {
      vacation: { split: "15/15", periods: [{ start: "2026-07-01", days: 15 }, { start: "2027-01-05", days: 15 }], advance13thOnPeriod: 0 },
      thirteenth: { installments: [{ date: "2026-12-20" }] },
    };
    expect(pick(config, 400001)).toEqual([
      ["2026-06-29", "13º salário (adiantamento nas férias)", 200001, "estimated"],
      ["2026-06-29", "1/3 de férias (15 dias)", 66667, "estimated"],
      ["2026-12-20", "13º salário (2ª parcela)", 200000, "estimated"],
      ["2027-01-03", "1/3 de férias (15 dias)", 66667, "estimated"],
    ]);
  });

  it("uses typed amounts as scheduled, and drops entries typed as zero", () => {
    const config: YearConfig = {
      vacation: { split: "15/15", periods: [{ start: "2026-07-01", days: 15, amount: 70000 }, { start: "2026-08-01", days: 15, amount: 0 }] },
      thirteenth: { installments: [{ date: "2026-11-30" }, { date: "2026-12-20", amount: 150000 }] },
    };
    expect(pick(config)).toEqual([
      ["2026-06-29", "1/3 de férias (15 dias)", 70000, "scheduled"],
      ["2026-11-30", "13º salário (1ª parcela)", 200000, "estimated"],
      ["2026-12-20", "13º salário (2ª parcela)", 150000, "scheduled"],
    ]);
  });

  it("splits the rest evenly, the last installment taking the rounding", () => {
    const config: YearConfig = { vacation: null, thirteenth: { installments: [{ date: "2026-10-30" }, { date: "2026-11-30" }, { date: "2026-12-20" }] } };
    expect(salaryExtraEntries(100000, config).map((e) => e.amount)).toEqual([33333, 33333, 33334]);
  });
});

describe("vacationThird", () => {
  it("is a third of the days' salary", () => {
    expect(vacationThird(300000, 30)).toBe(100000);
    expect(vacationThird(300000, 15)).toBe(50000);
  });
});
