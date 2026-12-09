"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { SETUP, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { investments } from "@/db/schema";
import { requireSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; message: string };

const overrideSchema = z.object({ id: z.uuid(), value: z.string().trim().max(40, "Até 40 caracteres") });

/** The liquidity typed by the user; empty goes back to the derived one. */
export async function setLiquidityOverride(id: string, value: string): Promise<ActionResult> {
  await requireSession();
  const parsed = overrideSchema.safeParse({ id, value });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Valor inválido" };
  const updated = await db
    .update(investments)
    .set({ liquidityOverride: parsed.data.value || null })
    .where(eq(investments.id, parsed.data.id))
    .returning({ id: investments.id });
  if (updated.length === 0) return { ok: false, message: "Investimento não encontrado" };
  invalidate(SETUP);
  refresh();
  return { ok: true };
}
