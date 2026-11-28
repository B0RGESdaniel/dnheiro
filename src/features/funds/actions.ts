"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { investments, reserves } from "@/db/schema";
import type { ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";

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
