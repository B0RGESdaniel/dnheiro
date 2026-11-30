"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { salarySettings, vacations } from "@/db/schema";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { salarySchema, vacationSchema, type SalaryFormValues, type VacationFormValues } from "./schema";

export async function saveSalary(values: SalaryFormValues): Promise<ActionResult<keyof SalaryFormValues>> {
  await requireSession();
  const parsed = salarySchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const row = { ...parsed.data, updatedAt: new Date() };
  await db.insert(salarySettings).values({ id: 1, ...row }).onConflictDoUpdate({ target: salarySettings.id, set: row });
  refresh();
  return { ok: true };
}

/** Creates a vacation, or updates the one with `id`. */
export async function saveVacation(values: VacationFormValues, id?: string): Promise<ActionResult<keyof VacationFormValues>> {
  await requireSession();
  const parsed = vacationSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Férias inválidas" };

  const row = { startDate: parsed.data.start, days: parsed.data.days, thirteenthAdvance: parsed.data.thirteenthAdvance };
  try {
    if (target) {
      const updated = await db.update(vacations).set(row).where(eq(vacations.id, target.data)).returning({ id: vacations.id });
      if (updated.length === 0) return { ok: false, message: "Férias não encontradas" };
    } else {
      await db.insert(vacations).values(row);
    }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, fieldErrors: { start: "Já há férias começando nesse dia" } };
    throw error;
  }
  refresh();
  return { ok: true };
}

export async function deleteVacation(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Férias inválidas" };
  await db.delete(vacations).where(eq(vacations.id, target.data));
  refresh();
  return { ok: true };
}
