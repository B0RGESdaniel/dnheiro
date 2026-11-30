"use server";

import { and, asc, eq, not, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { investments, reserves } from "@/db/schema";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { fundInputSchema, type FundFormValues } from "./schema";

/** Creates a fund, or updates the one with `id`. */
export async function saveFund(values: FundFormValues, id?: string): Promise<ActionResult<keyof FundFormValues>> {
  await requireSession();
  const parsed = fundInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Fundo inválido" };
  try {
    if (target) {
      const updated = await db.update(reserves).set(parsed.data).where(eq(reserves.id, target.data)).returning({ id: reserves.id });
      if (updated.length === 0) return { ok: false, message: "Fundo não encontrado" };
    } else {
      // Last in line for what the month can set aside.
      await db.insert(reserves).values({ ...parsed.data, priority: sql`(select coalesce(max(${reserves.priority}), 0) + 1 from ${reserves})` });
    }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return { ok: false, fieldErrors: { name: "Já existe um fundo com esse nome" } };
  }
  refresh();
  return { ok: true };
}

/** Its holdings stay, without a fund, and are asked about again in Pendências. The default fund can't go. */
export async function deleteFund(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Fundo inválido" };
  const deleted = await db
    .delete(reserves)
    .where(and(eq(reserves.id, target.data), not(reserves.isDefault)))
    .returning({ id: reserves.id });
  if (deleted.length === 0) return { ok: false, message: "O fundo padrão não pode ser excluído" };
  refresh();
  return { ok: true };
}

/** Puts the whole holding in a fund and stops asking about it. */
export async function setHoldingFund(investmentId: string, fundId: string): Promise<ActionResult> {
  await requireSession();
  const ids = z.object({ investmentId: z.uuid(), fundId: z.uuid() }).safeParse({ investmentId, fundId });
  if (!ids.success) return { ok: false, message: "Fundo inválido" };
  const [fund] = await db.select({ id: reserves.id }).from(reserves).where(eq(reserves.id, ids.data.fundId));
  if (!fund) return { ok: false, message: "Fundo não encontrado" };
  const updated = await db
    .update(investments)
    .set({ fundId: fund.id, fundConfirmedAt: new Date() })
    .where(eq(investments.id, ids.data.investmentId))
    .returning({ id: investments.id });
  if (updated.length === 0) return { ok: false, message: "Ativo não encontrado" };
  refresh();
  return { ok: true };
}

/** Moves a fund one place up or down in line for what the month can set aside. */
export async function moveFund(id: string, direction: "up" | "down"): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success || (direction !== "up" && direction !== "down")) return { ok: false, message: "Fundo inválido" };
  const order = await db.select({ id: reserves.id }).from(reserves).orderBy(asc(reserves.priority), asc(reserves.name));
  const index = order.findIndex((f) => f.id === target.data);
  const other = index + (direction === "up" ? -1 : 1);
  if (index < 0 || other < 0 || other >= order.length) return { ok: true };
  // Renumber the whole line so ties left by older rows can't stall a move.
  const next = order.map((f) => f.id);
  [next[index], next[other]] = [next[other]!, next[index]!];
  const positions = sql.join(
    next.map((fundId, i) => sql`when ${fundId}::uuid then ${i + 1}`),
    sql` `,
  );
  await db.update(reserves).set({ priority: sql`case ${reserves.id} ${positions} end` });
  refresh();
  return { ok: true };
}
