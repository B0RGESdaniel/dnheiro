"use server";

import { and, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import { z } from "zod";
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
 * A category's budget from `month` on, as delete + insert: the default (dropping `month`'s
 * adjustment, so the new default shows) or `month`'s adjustment.
 */
function replaceCap(month: string, owner: BudgetOwner, scope: CapScope, amount: number) {
  const target = scope === "default" ? null : month;
  return [
    db.delete(budgetLines).where(and(ownerIs(owner), target === null ? defaultOrMonth(month) : eq(budgetLines.month, month))),
    db.insert(budgetLines).values({ month: target, ...owner, amount }),
  ] as const;
}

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
  // Replace in one batch: atomic, and no reliance on ON CONFLICT with NULLS NOT DISTINCT.
  await db.batch(replaceCap(month.data, owner.data, scope.data, parsedAmount.data));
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

/** A category's lines a rebalance touches, as they were: the default and the month's adjustment. */
export type BudgetSnapshot = { month: string; lines: { categoryId: string; default: number | null; month: number | null }[] };

const rebalanceSchema = z.object({
  month: monthSchema,
  scope: capScopeSchema,
  lines: z.array(z.object({ categoryId: z.uuid(), amount: budgetAmountSchema })).min(1),
});

const snapshotSchema = z.object({
  month: monthSchema,
  lines: z.array(z.object({ categoryId: z.uuid(), default: budgetAmountSchema.nullable(), month: budgetAmountSchema.nullable() })).min(1),
});

/**
 * Saves the rebalance's budgets in one batch, for the month only or from it on (the defaults;
 * other months' adjustments stay). Returns how the lines were, for "Desfazer".
 */
export async function rebalanceBudgets(input: {
  month: string;
  scope: CapScope;
  lines: { categoryId: string; amount: number }[];
}): Promise<{ ok: true; undo: BudgetSnapshot } | { ok: false; message: string }> {
  await requireSession();
  const parsed = rebalanceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Valor inválido" };
  const { month, scope, lines } = parsed.data;
  const ids = lines.map((l) => l.categoryId);

  const before = await db
    .select({ categoryId: budgetLines.categoryId, month: budgetLines.month, amount: budgetLines.amount })
    .from(budgetLines)
    .where(and(inArray(budgetLines.categoryId, ids), defaultOrMonth(month)));
  const undo: BudgetSnapshot = {
    month,
    lines: ids.map((categoryId) => ({
      categoryId,
      default: before.find((b) => b.categoryId === categoryId && b.month === null)?.amount ?? null,
      month: before.find((b) => b.categoryId === categoryId && b.month === month)?.amount ?? null,
    })),
  };

  const [first, ...rest] = lines.flatMap((l) => replaceCap(month, { categoryId: l.categoryId }, scope, l.amount));
  await db.batch([first!, ...rest]);
  invalidate(SETUP);
  refresh();
  return { ok: true, undo };
}

/** Puts back the lines a rebalance replaced (its "Desfazer"): the default and the month's adjustment. */
export async function restoreBudgets(snapshot: BudgetSnapshot): Promise<ActionResult> {
  await requireSession();
  const parsed = snapshotSchema.safeParse(snapshot);
  if (!parsed.success) return INVALID;
  const { month, lines } = parsed.data;
  const values = lines.flatMap((l) => [
    ...(l.default === null ? [] : [{ month: null, categoryId: l.categoryId, amount: l.default }]),
    ...(l.month === null ? [] : [{ month, categoryId: l.categoryId, amount: l.month }]),
  ]);
  const clear = db.delete(budgetLines).where(and(inArray(budgetLines.categoryId, lines.map((l) => l.categoryId)), defaultOrMonth(month)));
  if (values.length > 0) await db.batch([clear, db.insert(budgetLines).values(values)]);
  else await clear;
  invalidate(SETUP);
  refresh();
  return { ok: true };
}
