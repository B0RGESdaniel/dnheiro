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
  return and(monthIs(budgetLines.month, key.month), eq(budgetLines.categoryId, key.categoryId));
}

/** Sets a cap (the default, or this month's adjustment), creating it if needed. */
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

/** Removes a cap: a month's adjustment (back to the default) or the default itself. */
export async function removeBudgetLine(key: BudgetKey): Promise<ActionResult> {
  await requireSession();
  const parsed = budgetKeySchema.safeParse(key);
  if (!parsed.success) return INVALID;
  await db.delete(budgetLines).where(whereLine(parsed.data));
  refresh();
  return { ok: true };
}
