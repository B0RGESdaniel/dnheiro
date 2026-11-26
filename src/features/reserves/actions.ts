"use server";

import { and, eq, ne } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { reserveAllocations, reserveDismissals, reserveMilestones, reserves } from "@/db/schema";
import { zodFailure, type ActionResult as FormResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { shareFits } from "./reserve";
import {
  allocationSchema,
  milestoneSchema,
  reserveInputSchema,
  type AllocationFormValues,
  type MilestoneFormValues,
  type ReserveFormValues,
} from "./schema";
import { recordReachedMilestones } from "./service";

export type ActionResult = { ok: true } | { ok: false; message: string };

/** Creates a reserve, or updates the one with `id`. */
export async function saveReserve(values: ReserveFormValues, id?: string): Promise<FormResult<keyof ReserveFormValues>> {
  await requireSession();
  const parsed = reserveInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Reserva inválida" };

  // The manual amount is dated whenever it's saved.
  const data = { ...parsed.data, savedUpdatedAt: new Date() };
  try {
    if (target) {
      const updated = await db.update(reserves).set(data).where(eq(reserves.id, target.data)).returning({ id: reserves.id });
      if (updated.length === 0) return { ok: false, message: "Reserva não encontrada" };
    } else {
      await db.insert(reserves).values(data);
    }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const message = String((error as { cause?: { constraint?: string } }).cause?.constraint ?? "");
    if (message.includes("emergency")) return { ok: false, fieldErrors: { kind: "Já existe uma reserva de emergência" } };
    if (message.includes("project")) return { ok: false, fieldErrors: { projectId: "Esse projeto já tem uma reserva" } };
    return { ok: false, fieldErrors: { name: "Já existe uma reserva com esse nome" } };
  }
  await recordReachedMilestones();
  refresh();
  return { ok: true };
}

const idSchema = z.uuid();

/** Archived reserves leave the totals, the pickers and the Inbox; their allocations stay. */
export async function setReserveArchived(id: string, archived: boolean): Promise<ActionResult> {
  await requireSession();
  const target = idSchema.safeParse(id);
  if (!target.success) return { ok: false, message: "Reserva inválida" };
  await db.update(reserves).set({ archived }).where(eq(reserves.id, target.data));
  refresh();
  return { ok: true };
}

/** Its investments stay, unallocated (they come back to the Inbox). */
export async function deleteReserve(id: string): Promise<ActionResult> {
  await requireSession();
  const target = idSchema.safeParse(id);
  if (!target.success) return { ok: false, message: "Reserva inválida" };
  await db.delete(reserves).where(eq(reserves.id, target.data));
  refresh();
  return { ok: true };
}

/** Gives a share of an investment to a reserve (or changes it); its shares stay at 100% or less. */
export async function saveAllocation(values: AllocationFormValues): Promise<FormResult<keyof AllocationFormValues>> {
  await requireSession();
  const parsed = allocationSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const { investmentId, reserveId, share } = parsed.data;

  const others = await db
    .select({ shareBp: reserveAllocations.shareBp })
    .from(reserveAllocations)
    .where(and(eq(reserveAllocations.investmentId, investmentId), ne(reserveAllocations.reserveId, reserveId)));
  if (!shareFits(others.map((o) => o.shareBp), share)) {
    return { ok: false, fieldErrors: { share: "Passa de 100% do ativo somando as outras reservas" } };
  }
  await db.batch([
    db
      .insert(reserveAllocations)
      .values({ investmentId, reserveId, shareBp: share })
      .onConflictDoUpdate({ target: [reserveAllocations.investmentId, reserveAllocations.reserveId], set: { shareBp: share } }),
    db.delete(reserveDismissals).where(eq(reserveDismissals.investmentId, investmentId)),
  ]);
  await recordReachedMilestones();
  refresh();
  return { ok: true };
}

export async function removeAllocation(investmentId: string, reserveId: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ investmentId: z.uuid(), reserveId: z.uuid() }).safeParse({ investmentId, reserveId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  await db
    .delete(reserveAllocations)
    .where(and(eq(reserveAllocations.investmentId, input.data.investmentId), eq(reserveAllocations.reserveId, input.data.reserveId)));
  refresh();
  return { ok: true };
}

/** Inbox: the whole investment goes to a reserve. */
export async function allocateWholeInvestment(investmentId: string, reserveId: string): Promise<ActionResult> {
  const result = await saveAllocation({ investmentId, reserveId, share: "100" });
  return result.ok ? result : { ok: false, message: result.message ?? Object.values(result.fieldErrors ?? {})[0] ?? "Dados inválidos" };
}

/** "Not for any reserve": the Inbox stops asking. */
export async function dismissInvestment(investmentId: string): Promise<ActionResult> {
  await requireSession();
  const target = idSchema.safeParse(investmentId);
  if (!target.success) return { ok: false, message: "Investimento inválido" };
  await db.insert(reserveDismissals).values({ investmentId: target.data }).onConflictDoNothing();
  refresh();
  return { ok: true };
}

export async function addMilestone(reserveId: string, values: MilestoneFormValues): Promise<FormResult<keyof MilestoneFormValues>> {
  await requireSession();
  const target = idSchema.safeParse(reserveId);
  if (!target.success) return { ok: false, message: "Reserva inválida" };
  const parsed = milestoneSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  try {
    await db.insert(reserveMilestones).values({ reserveId: target.data, amount: parsed.data.amount });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, fieldErrors: { amount: "Esse marco já existe" } };
    throw error;
  }
  await recordReachedMilestones();
  refresh();
  return { ok: true };
}

export async function deleteMilestone(id: string): Promise<ActionResult> {
  await requireSession();
  const target = idSchema.safeParse(id);
  if (!target.success) return { ok: false, message: "Marco inválido" };
  await db.delete(reserveMilestones).where(eq(reserveMilestones.id, target.data));
  refresh();
  return { ok: true };
}
