"use server";

import { and, eq, notExists } from "drizzle-orm";
import { refresh } from "next/cache";
import { SETUP, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { accounts, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import {
  accountInputSchema,
  type AccountField,
  type AccountFormValues,
  type AccountInput,
} from "./schema";

function toRow(input: AccountInput) {
  return {
    type: input.type,
    name: input.name,
    institution: input.institution,
    color: input.color,
    closingDay: input.type === "credit" ? input.closingDay : null,
    dueDay: input.type === "credit" ? input.dueDay : null,
  };
}

/** Creates a manual account or card, or updates the one with `id` (its type never changes). */
export async function saveAccount(values: AccountFormValues, id?: string): Promise<ActionResult<AccountField>> {
  await requireSession();
  const parsed = accountInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Conta inválida" };

  if (target) {
    const updated = await db
      .update(accounts)
      .set(toRow(parsed.data))
      .where(and(eq(accounts.id, target.data), eq(accounts.type, parsed.data.type)))
      .returning({ id: accounts.id });
    if (updated.length === 0) return { ok: false, message: "Conta não encontrada" };
  } else {
    await db.insert(accounts).values({ ...toRow(parsed.data), source: "manual" });
  }
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

export async function deleteAccount(accountId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(accountId);
  if (!id.success) return { ok: false, message: "Conta inválida" };

  // Deleting would cascade to transactions and bills; only allow it for empty accounts,
  // checked in the same statement so a concurrent import can't slip in between.
  const deleted = await db
    .delete(accounts)
    .where(
      and(
        eq(accounts.id, id.data),
        notExists(db.select().from(transactions).where(eq(transactions.accountId, id.data))),
      ),
    )
    .returning({ id: accounts.id });
  if (deleted.length === 0) {
    return { ok: false, message: "Esta conta tem transações e não pode ser excluída" };
  }
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** "Tratar como investimento": a checking account's balance counts in Investimentos instead of Contas. */
export async function setCountsAsInvestment(accountId: string, value: boolean): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(accountId);
  if (!id.success) return { ok: false, message: "Conta inválida" };
  const updated = await db
    .update(accounts)
    .set({ countsAsInvestment: value })
    .where(and(eq(accounts.id, id.data), eq(accounts.type, "checking")))
    .returning({ id: accounts.id });
  if (updated.length === 0) return { ok: false, message: "Conta não encontrada" };
  invalidate(SETUP);
  refresh();
  return { ok: true };
}
