"use server";

import { and, eq, not } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { investments, reserves } from "@/db/schema";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { fundInputSchema, type FundFormValues } from "./schema";

/** Creates a motivo, or updates the one with `id`. */
export async function saveFund(values: FundFormValues, id?: string): Promise<ActionResult<keyof FundFormValues>> {
  await requireSession();
  const parsed = fundInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Motivo inválido" };
  try {
    if (target) {
      const updated = await db.update(reserves).set(parsed.data).where(eq(reserves.id, target.data)).returning({ id: reserves.id });
      if (updated.length === 0) return { ok: false, message: "Motivo não encontrado" };
    } else {
      await db.insert(reserves).values(parsed.data);
    }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return { ok: false, fieldErrors: { name: "Já existe um motivo com esse nome" } };
  }
  refresh();
  return { ok: true };
}

/** Its holdings move to the default motivo (Investimentos), which can't go. */
export async function deleteFund(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Motivo inválido" };
  const [fallback] = await db.select({ id: reserves.id }).from(reserves).where(eq(reserves.isDefault, true));
  if (!fallback || fallback.id === target.data) return { ok: false, message: "O motivo padrão não pode ser excluído" };
  await db.batch([
    db.update(investments).set({ fundId: fallback.id }).where(eq(investments.fundId, target.data)),
    db.delete(reserves).where(and(eq(reserves.id, target.data), not(reserves.isDefault))),
  ]);
  refresh();
  return { ok: true };
}

/** Gives the whole holding a motivo and stops asking about it. */
export async function setHoldingFund(investmentId: string, fundId: string): Promise<ActionResult> {
  await requireSession();
  const ids = z.object({ investmentId: z.uuid(), fundId: z.uuid() }).safeParse({ investmentId, fundId });
  if (!ids.success) return { ok: false, message: "Motivo inválido" };
  const [fund] = await db.select({ id: reserves.id }).from(reserves).where(eq(reserves.id, ids.data.fundId));
  if (!fund) return { ok: false, message: "Motivo não encontrado" };
  const updated = await db
    .update(investments)
    .set({ fundId: fund.id, fundConfirmedAt: new Date() })
    .where(eq(investments.id, ids.data.investmentId))
    .returning({ id: investments.id });
  if (updated.length === 0) return { ok: false, message: "Aplicação não encontrada" };
  refresh();
  return { ok: true };
}
