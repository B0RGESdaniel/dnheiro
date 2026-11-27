"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { salaryExtras } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { yearConfigSchema, type YearConfigInput } from "./schema";

export type ActionResult = { ok: true } | { ok: false; message: string };

/** Saves a year's 13th and vacation configuration. */
export async function saveSalaryExtras(input: YearConfigInput): Promise<ActionResult> {
  await requireSession();
  const parsed = yearConfigSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Configuração inválida" };
  const { year, ...values } = parsed.data;
  const data = { ...values, updatedAt: new Date() };
  await db.insert(salaryExtras).values({ year, ...data }).onConflictDoUpdate({ target: salaryExtras.year, set: data });
  refresh();
  return { ok: true };
}

/** Back to the default: the 13th on 30/11 and 20/12, no vacation, salary from the history. */
export async function resetSalaryExtras(year: number): Promise<ActionResult> {
  await requireSession();
  const parsed = z.number().int().safeParse(year);
  if (!parsed.success) return { ok: false, message: "Ano inválido" };
  await db.delete(salaryExtras).where(eq(salaryExtras.year, parsed.data));
  refresh();
  return { ok: true };
}
