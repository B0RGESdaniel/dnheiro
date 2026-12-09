"use server";

import { refresh } from "next/cache";
import { FINANCE, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { transferRejections } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { pairLegs } from "./service";

export type ActionResult = { ok: true } | { ok: false; message: string };

/** Revisão: "this outflow went to that account". */
export async function pairTransfer(outflowId: string, inflowId: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ outflowId: z.uuid(), inflowId: z.uuid() }).safeParse({ outflowId, inflowId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  if (!(await pairLegs(input.data.outflowId, input.data.inflowId, { reviewed: true }))) {
    return { ok: false, message: "Uma das transações já foi marcada como transferência" };
  }
  invalidate(FINANCE);
  refresh();
  return { ok: true };
}

/** Revisão: "not a transfer between my accounts". Remembered for each pair. */
export async function rejectTransfer(outflowId: string, inflowIds: string[]): Promise<ActionResult> {
  await requireSession();
  const input = z
    .object({ outflowId: z.uuid(), inflowIds: z.array(z.uuid()).min(1).max(50) })
    .safeParse({ outflowId, inflowIds });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  await db
    .insert(transferRejections)
    .values(input.data.inflowIds.map((inflowId) => ({ outflowId: input.data.outflowId, inflowId })))
    .onConflictDoNothing();
  invalidate(FINANCE);
  refresh();
  return { ok: true };
}
