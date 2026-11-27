"use server";

import { and, eq, isNull, type SQL } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { budgetLines, budgetShares, categories } from "@/db/schema";
import { isValidYearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import type { BudgetGroup } from "./budget";
import {
  budgetAmountSchema,
  budgetKeySchema,
  modelSharesSchema,
  shareBpSchema,
  shareKeySchema,
  type BudgetKey,
  type ShareKey,
} from "./schema";

export type ActionResult = { ok: true } | { ok: false; message: string };

const INVALID: ActionResult = { ok: false, message: "Valor inválido" };

function monthIs(column: typeof budgetLines.month | typeof budgetShares.month, month: string | null): SQL {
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

function whereShare(key: ShareKey): SQL | undefined {
  return and(monthIs(budgetShares.month, key.month), eq(budgetShares.group, key.group));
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

/** Sets a group's target share (basis points). */
export async function setBudgetShare(key: ShareKey, shareBp: number): Promise<ActionResult> {
  await requireSession();
  const parsedKey = shareKeySchema.safeParse(key);
  const parsedShare = shareBpSchema.safeParse(shareBp);
  if (!parsedKey.success || !parsedShare.success) return INVALID;
  await db.batch([
    db.delete(budgetShares).where(whereShare(parsedKey.data)),
    db.insert(budgetShares).values({ ...parsedKey.data, shareBp: parsedShare.data }),
  ]);
  refresh();
  return { ok: true };
}

/** Drops a month's target share, back to the default. */
export async function removeBudgetShare(key: ShareKey): Promise<ActionResult> {
  await requireSession();
  const parsed = shareKeySchema.safeParse(key);
  if (!parsed.success) return INVALID;
  await db.delete(budgetShares).where(whereShare(parsed.data));
  refresh();
  return { ok: true };
}

/** Writes the group shares of a model at once (the default, or one month). */
export async function applyModel(month: string | null, shares: Record<BudgetGroup, number>): Promise<ActionResult> {
  await requireSession();
  const parsedMonth = z.string().refine(isValidYearMonth).nullable().safeParse(month);
  const parsedShares = modelSharesSchema.safeParse(shares);
  if (!parsedMonth.success || !parsedShares.success) return INVALID;
  const target = parsedMonth.data;
  await db.batch([
    db.delete(budgetShares).where(monthIs(budgetShares.month, target)),
    db.insert(budgetShares).values(
      Object.entries(parsedShares.data).map(([group, shareBp]) => ({ month: target, group: group as BudgetGroup, shareBp })),
    ),
  ]);
  refresh();
  return { ok: true };
}

const prioritySchema = z.object({ categoryId: z.uuid(), priority: z.union([z.literal(3), z.literal(4)]) });

/** Moves a category's spending between Essenciais (3) and Estilo de vida (4). */
export async function setCategoryPriority(categoryId: string, priority: 3 | 4): Promise<ActionResult> {
  await requireSession();
  const parsed = prioritySchema.safeParse({ categoryId, priority });
  if (!parsed.success) return INVALID;
  await db.update(categories).set({ budgetPriority: parsed.data.priority }).where(eq(categories.id, parsed.data.categoryId));
  refresh();
  return { ok: true };
}
