"use server";

import { and, eq, isNull, or, type SQL } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { budgetLines } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { budgetAmountSchema, budgetKeySchema, capScopeSchema, type BudgetKey, type CapScope } from "./schema";

export type ActionResult = { ok: true } | { ok: false; message: string };

const INVALID: ActionResult = { ok: false, message: "Valor inválido" };

function monthIs(column: typeof budgetLines.month, month: string | null): SQL {
  return month === null ? isNull(column) : eq(column, month);
}

function whereLine(key: BudgetKey): SQL | undefined {
  return and(monthIs(budgetLines.month, key.month), eq(budgetLines.categoryId, key.categoryId));
}

/**
 * Sets a category's cap from the month on screen: for every month (the default, which also drops
 * this month's adjustment so the new default shows) or only for this one.
 */
export async function saveCap(input: { month: string; categoryId: string; scope: CapScope }, amount: number): Promise<ActionResult> {
  await requireSession();
  const key = budgetKeySchema.safeParse({ month: input.month, categoryId: input.categoryId });
  const scope = capScopeSchema.safeParse(input.scope);
  const parsedAmount = budgetAmountSchema.safeParse(amount);
  if (!key.success || !scope.success || !parsedAmount.success || key.data.month === null) return INVALID;
  const { month, categoryId } = key.data;
  const target = scope.data === "default" ? null : month;

  // Replace in one batch: atomic, and no reliance on ON CONFLICT with NULLS NOT DISTINCT.
  await db.batch([
    db
      .delete(budgetLines)
      .where(and(eq(budgetLines.categoryId, categoryId), target === null ? or(isNull(budgetLines.month), eq(budgetLines.month, month)) : eq(budgetLines.month, month))),
    db.insert(budgetLines).values({ month: target, categoryId, amount: parsedAmount.data }),
  ]);
  refresh();
  return { ok: true };
}

/** Removes a cap line: a month's adjustment (back to the default) or the default itself. */
export async function removeBudgetLine(key: BudgetKey): Promise<ActionResult> {
  await requireSession();
  const parsed = budgetKeySchema.safeParse(key);
  if (!parsed.success) return INVALID;
  await db.delete(budgetLines).where(whereLine(parsed.data));
  refresh();
  return { ok: true };
}

/** Removes a category's cap from the month on screen on: the default and this month's adjustment. */
export async function removeCap(input: { month: string; categoryId: string }): Promise<ActionResult> {
  await requireSession();
  const parsed = budgetKeySchema.safeParse(input);
  if (!parsed.success || parsed.data.month === null) return INVALID;
  await db
    .delete(budgetLines)
    .where(and(eq(budgetLines.categoryId, parsed.data.categoryId), or(isNull(budgetLines.month), eq(budgetLines.month, parsed.data.month))));
  refresh();
  return { ok: true };
}
