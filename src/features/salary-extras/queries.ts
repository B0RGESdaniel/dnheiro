import "server-only";
import { cache } from "react";
import { db } from "@/db";
import { salaryExtras } from "@/db/schema";
import { defaultYearConfig, salaryExtraEntries, type SalaryExtraEntry, type YearConfig } from "./extras";

export type SalaryExtrasYear = YearConfig & {
  year: number;
  /** Typed by the user; null = the estimate from the history. */
  salaryBase: number | null;
  /** No row: the default. */
  isDefault: boolean;
};

/** Each configured year, by year. Deduped per request. */
const listConfigs = cache(async (): Promise<Map<number, SalaryExtrasYear>> => {
  const rows = await db.select().from(salaryExtras);
  return new Map(rows.map((r) => [r.year, { year: r.year, salaryBase: r.salaryBase, vacation: r.vacation, thirteenth: r.thirteenth, isDefault: false }]));
});

export async function getSalaryExtrasYear(year: number): Promise<SalaryExtrasYear> {
  return (await listConfigs()).get(year) ?? { year, salaryBase: null, ...defaultYearConfig(year), isDefault: true };
}

/**
 * The 13th and vacation entries of the given years and the year before them (a vacation period can
 * be paid in the next year), each year from its configuration or the default.
 */
export async function salaryExtraEntriesFor(years: readonly number[], salaryEstimate: number): Promise<SalaryExtraEntry[]> {
  if (years.length === 0) return [];
  const from = Math.min(...years) - 1;
  const to = Math.max(...years);
  const entries: SalaryExtraEntry[] = [];
  for (let year = from; year <= to; year++) {
    const config = await getSalaryExtrasYear(year);
    const salary = config.salaryBase ?? salaryEstimate;
    if (salary > 0) entries.push(...salaryExtraEntries(salary, config).map((e) => ({ ...e, key: `${year}:${e.key}` })));
  }
  return entries;
}
