"use server";

import { and, eq, isNull, type SQL } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { budgetLines } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { budgetAmountSchema, budgetKeySchema, type BudgetKey } from "./schema";

export type ActionResult = { ok: true } | { ok: false; message: string };

const INVALID: ActionResult = { ok: false, message: "Valor inválido" };

function monthIs(column: typeof budgetLines.month, month: string | null): SQL {
  return month === null ? isNull(column) : eq(column, month);
}

function whereLine(key: BudgetKey): SQL | undefined {
  return and(
    monthIs(budgetLines.month, key.month),
    eq(budgetLines.kind, key.kind),
    key.categoryId === null ? isNull(budgetLines.categoryId) : eq(budgetLines.categoryId, key.categoryId),
    key.reserveId === null ? isNull(budgetLines.reserveId) : eq(budgetLines.reserveId, key.reserveId),
  );
}

/** Sets an amount (the default, or this month's adjustment), creating it if needed. */
export async function setBudgetAmount(key: BudgetKey, amount: number): Promise<ActionResult> {
  await requireSession();
  const parsedKey = budgetKeySchema.safeParse(key);
  const parsedAmount = budgetAmountSchema.safeParse(amount);
  if (!parsedKey.success || !parsedAmount.success) return INVALID;

  // Replace in one batch: atomic, and no reliance on ON CONFLICT with NULLS NOT DISTINCT.
  await db.batch([
    db.delete(budgetLines).where(whereLine(parsedKey.data)),
    db.insert(budgetLines).values({ ...parsedKey.data, amount: parsedAmount.data }),
  ]);
  refresh();
  return { ok: true };
}

/** Removes an amount: a month's adjustment (back to the default) or a default (e.g. a cap). */
export async function removeBudgetLine(key: BudgetKey): Promise<ActionResult> {
  await requireSession();
  const parsed = budgetKeySchema.safeParse(key);
  if (!parsed.success) return INVALID;
  await db.delete(budgetLines).where(whereLine(parsed.data));
  refresh();
  return { ok: true };
}
