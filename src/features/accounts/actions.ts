"use server";

import { and, eq, notExists } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { accounts, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { accountInputSchema, type AccountField, type AccountFormState, type AccountInput } from "./schema";

const FIELDS: AccountField[] = ["name", "institution", "color", "closingDay", "dueDay"];

function parseForm(formData: FormData) {
  return accountInputSchema.safeParse(Object.fromEntries(formData));
}

function errorState(error: z.ZodError): AccountFormState {
  const { fieldErrors } = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  return {
    ok: false,
    fieldErrors: Object.fromEntries(FIELDS.map((field) => [field, fieldErrors[field]?.[0]])),
  };
}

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

export async function createAccount(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  await requireSession();
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  await db.insert(accounts).values({ ...toRow(parsed.data), source: "manual" });
  refresh();
  return { ok: true, message: parsed.data.type === "credit" ? "Cartão criado" : "Conta criada" };
}

export async function updateAccount(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Conta inválida" };
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  // The type is fixed after creation: an account never turns into a card or vice versa.
  const updated = await db
    .update(accounts)
    .set(toRow(parsed.data))
    .where(and(eq(accounts.id, id.data), eq(accounts.type, parsed.data.type)))
    .returning({ id: accounts.id });
  if (updated.length === 0) return { ok: false, message: "Conta não encontrada" };
  refresh();
  return { ok: true, message: "Alterações salvas" };
}

export async function deleteAccount(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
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
  refresh();
  return { ok: true, message: "Excluída" };
}
