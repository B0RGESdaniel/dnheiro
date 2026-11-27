"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { plannedEntries } from "@/db/schema";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { plannedEntryFormSchema, type PlannedEntryFormValues } from "./schema";

/** Creates a planned entry, or updates the one with `id`. */
export async function savePlannedEntry(
  values: PlannedEntryFormValues,
  id?: string,
): Promise<ActionResult<keyof PlannedEntryFormValues>> {
  await requireSession();
  const parsed = plannedEntryFormSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Entrada inválida" };

  if (target) {
    const updated = await db
      .update(plannedEntries)
      .set(parsed.data)
      .where(eq(plannedEntries.id, target.data))
      .returning({ id: plannedEntries.id });
    if (updated.length === 0) return { ok: false, message: "Entrada não encontrada" };
  } else {
    await db.insert(plannedEntries).values(parsed.data);
  }
  refresh();
  return { ok: true };
}

export async function deletePlannedEntry(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Entrada inválida" };
  await db.delete(plannedEntries).where(eq(plannedEntries.id, target.data));
  refresh();
  return { ok: true };
}
