"use server";

import { and, eq, isNull, or, type SQL } from "drizzle-orm";
import { refresh } from "next/cache";
import { SETUP, invalidate } from "@/lib/cache";
import { db } from "@/db";
import { budgetLines } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { budgetAmountSchema, budgetKeySchema, budgetOwnerSchema, capScopeSchema, monthSchema, type BudgetKey, type BudgetOwner, type CapScope } from "./schema";

export type ActionResult = { ok: true } | { ok: false; message: string };

const INVALID: ActionResult = { ok: false, message: "Valor inválido" };

function ownerIs(owner: BudgetOwner): SQL {
  return eq(budgetLines.categoryId, owner.categoryId);
}

function monthIs(month: string | null): SQL {
  return month === null ? isNull(budgetLines.month) : eq(budgetLines.month, month);
}

/** The owner's default and its adjustment for `month`. */
const defaultOrMonth = (month: string) => or(isNull(budgetLines.month), eq(budgetLines.month, month));

/**
 * Sets a category's budget from the month on screen: for every month
 * (the default, which also drops this month's adjustment so the new default shows) or only this one.
 */
export async function saveCap(input: { month: string; owner: BudgetOwner; scope: CapScope }, amount: number): Promise<ActionResult> {
  await requireSession();
  const month = monthSchema.safeParse(input.month);
  const owner = budgetOwnerSchema.safeParse(input.owner);
  const scope = capScopeSchema.safeParse(input.scope);
  const parsedAmount = budgetAmountSchema.safeParse(amount);
  if (!month.success || !owner.success || !scope.success || !parsedAmount.success) return INVALID;
  const target = scope.data === "default" ? null : month.data;

  // Replace in one batch: atomic, and no reliance on ON CONFLICT with NULLS NOT DISTINCT.
  await db.batch([
    db.delete(budgetLines).where(and(ownerIs(owner.data), target === null ? defaultOrMonth(month.data) : eq(budgetLines.month, month.data))),
    db.insert(budgetLines).values({ month: target, ...owner.data, amount: parsedAmount.data }),
  ]);
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Removes one line: a month's adjustment (back to the default) or the default itself. */
export async function removeBudgetLine(key: BudgetKey): Promise<ActionResult> {
  await requireSession();
  const parsed = budgetKeySchema.safeParse(key);
  if (!parsed.success) return INVALID;
  await db.delete(budgetLines).where(and(monthIs(parsed.data.month), ownerIs(parsed.data.owner)));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Removes the budget from the month on screen on: the default and this month's adjustment. */
export async function removeCap(input: { month: string; owner: BudgetOwner }): Promise<ActionResult> {
  await requireSession();
  const month = monthSchema.safeParse(input.month);
  const owner = budgetOwnerSchema.safeParse(input.owner);
  if (!month.success || !owner.success) return INVALID;
  await db.delete(budgetLines).where(and(ownerIs(owner.data), defaultOrMonth(month.data)));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}
