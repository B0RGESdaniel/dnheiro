"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { accounts } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { pluggySource } from "@/sources/pluggy/source";
import type { ProviderAccount } from "@/sources/types";
import { syncConnectedAccounts, type AccountSyncResult } from "./sync";

export type ProviderAccountOption = ProviderAccount & { linkedTo: string | null };

export type ProviderAccountsResult = { ok: true; accounts: ProviderAccountOption[] } | { ok: false; message: string };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Erro ao falar com a Pluggy";
}

/** Open Finance accounts available to connect, with the local account each is linked to. */
export async function listProviderAccounts(): Promise<ProviderAccountsResult> {
  await requireSession();
  if (!pluggySource.isConfigured()) return { ok: false, message: "Pluggy não configurada" };
  try {
    const [provider, linked] = await Promise.all([
      pluggySource.listAccounts(),
      db.select({ name: accounts.name, externalId: accounts.externalId }).from(accounts).where(eq(accounts.source, "pluggy")),
    ]);
    const linkedBy = new Map(linked.map((a) => [a.externalId, a.name]));
    return { ok: true, accounts: provider.map((a) => ({ ...a, linkedTo: linkedBy.get(a.externalId) ?? null })) };
  } catch (error) {
    return { ok: false, message: messageOf(error) };
  }
}

export type ConnectResult = { ok: true } | { ok: false; message: string };

/** Switches an account to Open Finance. Existing transactions stay; the cutover avoids overlap. */
export async function connectAccount(accountId: string, externalAccountId: string): Promise<ConnectResult> {
  await requireSession();
  const input = z.object({ accountId: z.uuid(), externalAccountId: z.string().min(1).max(100) }).safeParse({
    accountId,
    externalAccountId,
  });
  if (!input.success) return { ok: false, message: "Dados inválidos" };

  const [local] = await db.select().from(accounts).where(eq(accounts.id, input.data.accountId));
  if (!local) return { ok: false, message: "Conta não encontrada" };
  const provider = (await pluggySource.listAccounts()).find((a) => a.externalId === input.data.externalAccountId);
  if (!provider) return { ok: false, message: "Conta não encontrada na Pluggy" };
  if (provider.type !== local.type) {
    return { ok: false, message: provider.type === "credit" ? "Essa conta da Pluggy é um cartão" : "Essa conta da Pluggy é uma conta corrente" };
  }

  try {
    await db
      .update(accounts)
      .set({ source: "pluggy", externalId: provider.externalId })
      .where(eq(accounts.id, local.id));
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, message: "Essa conta da Pluggy já está ligada a outra conta" };
    throw error;
  }
  refresh();
  return { ok: true };
}

/** Back to manual: history is kept, new data comes from file imports. */
export async function disconnectAccount(accountId: string): Promise<ConnectResult> {
  await requireSession();
  const id = z.uuid().safeParse(accountId);
  if (!id.success) return { ok: false, message: "Dados inválidos" };
  await db
    .update(accounts)
    .set({ source: "manual", externalId: null })
    .where(and(eq(accounts.id, id.data), eq(accounts.source, "pluggy")));
  refresh();
  return { ok: true };
}

export type SyncState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "preview" | "done"; results: AccountSyncResult[] };

export async function runSync(_prev: SyncState, formData: FormData): Promise<SyncState> {
  await requireSession();
  if (!pluggySource.isConfigured()) return { status: "error", message: "Pluggy não configurada" };
  const dryRun = formData.get("intent") !== "sync";
  try {
    const results = await syncConnectedAccounts({ dryRun });
    if (results.length === 0) return { status: "error", message: "Nenhuma conta conectada ao Open Finance" };
    if (!dryRun) refresh();
    return { status: dryRun ? "preview" : "done", results };
  } catch (error) {
    return { status: "error", message: messageOf(error) };
  }
}
