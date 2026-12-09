"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { SETUP, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { accounts, bills, categories, transactions, type Account } from "@/db/schema";
import { autoLinkBillPayments } from "@/features/bills/auto-link-service";
import { runRecurringMatch } from "@/features/recurring/service";
import { runTransferMatch } from "@/features/transfers/service";
import { loadCompiledRules } from "@/features/rules/queries";
import { isValidIsoDate } from "@/lib/dates";
import { parseMoney } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { fileSource } from "@/sources/file-source";
import type { SourceResult } from "@/sources/types";
import { splitByCutover } from "@/features/sync/cutover";
import { latestDate } from "@/features/sync/queries";
import { inferBillDates } from "./bill-dates";
import { CsvFormatError, OfxFormatError } from "./parsers";
import { prepareTransactions, type PreparedTransaction } from "./prepare";
import type { ImportPreview, ImportState } from "./state";

// Server Actions accept up to 1 MB by default; bank exports are a few KB.
const MAX_FILE_BYTES = 900 * 1024;
const INSERT_CHUNK = 500;

class ImportError extends Error {}

type Loaded = {
  account: Account;
  file: File;
  parsed: SourceResult;
  prepared: PreparedTransaction[];
  skippedByCutover: number;
};

async function load(formData: FormData): Promise<Loaded> {
  const accountId = z.uuid().safeParse(formData.get("accountId"));
  if (!accountId.success) throw new ImportError("Escolha a conta ou o cartão de destino");

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new ImportError("Escolha um arquivo");
  if (file.size > MAX_FILE_BYTES) throw new ImportError("Arquivo grande demais (máximo 900 KB)");

  const [account] = await db.select().from(accounts).where(eq(accounts.id, accountId.data));
  if (!account) throw new ImportError("Conta não encontrada");

  let parsed: SourceResult;
  try {
    parsed = await fileSource.fetchTransactions({ bytes: new Uint8Array(await file.arrayBuffer()) });
  } catch (error) {
    if (error instanceof CsvFormatError || error instanceof OfxFormatError) throw new ImportError(error.message);
    throw error;
  }
  if (parsed.transactions.length === 0) throw new ImportError("O arquivo não tem transações");

  if (parsed.kind === "bill" && account.type !== "credit") {
    throw new ImportError(`Este arquivo é uma fatura, mas "${account.name}" é uma conta corrente`);
  }
  if (parsed.kind === "statement" && account.type !== "checking") {
    throw new ImportError(`Este arquivo é um extrato, mas "${account.name}" é um cartão`);
  }
  if (account.source === "pluggy") {
    throw new ImportError(`"${account.name}" está conectada ao Open Finance; desconecte para importar arquivos`);
  }

  const all = prepareTransactions(parsed.transactions, await loadCompiledRules(), parsed.kind);
  // Period already covered by Open Finance (account connected before) is not imported again.
  const { kept, skipped } = splitByCutover(all, await latestDate(account.id, "pluggy"));
  return { account, file, parsed, prepared: kept, skippedByCutover: skipped };
}

async function existingIds(accountId: string, prepared: PreparedTransaction[]): Promise<Set<string>> {
  const rows = await db
    .select({ externalId: transactions.externalId })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), inArray(transactions.externalId, prepared.map((t) => t.externalId))));
  return new Set(rows.map((r) => r.externalId));
}

/** Amount owed: everything on the bill except the previous bill's payment. */
function defaultBillTotal(prepared: PreparedTransaction[]): number {
  const net = prepared.filter((t) => t.kind !== "transfer").reduce((sum, t) => sum + t.amount, 0);
  return -net;
}

function toErrorState(error: unknown): ImportState {
  if (error instanceof ImportError) return { status: "error", message: error.message };
  throw error;
}

async function previewImport(formData: FormData): Promise<ImportState> {
  try {
    const { account, file, parsed, prepared, skippedByCutover } = await load(formData);
    const [existing, categoryRows] = await Promise.all([
      existingIds(account.id, prepared),
      db.select({ id: categories.id, name: categories.name }).from(categories),
    ]);
    const categoryNames = new Map(categoryRows.map((c) => [c.id, c.name]));

    const billDates =
      parsed.kind === "bill" && account.closingDay && account.dueDay
        ? inferBillDates({
            filename: file.name,
            transactionDates: prepared.map((t) => t.date),
            closingDay: account.closingDay,
            dueDay: account.dueDay,
          })
        : null;

    const preview: ImportPreview = {
      fileName: file.name,
      bank: parsed.bank,
      kind: parsed.kind,
      accountName: account.name,
      newCount: prepared.filter((t) => !existing.has(t.externalId)).length,
      existingCount: prepared.filter((t) => existing.has(t.externalId)).length,
      skippedByCutover,
      rows: prepared
        .map((t) => ({
          key: t.externalId,
          date: t.date,
          description: t.description,
          amount: t.amount,
          installment: t.installment ? `${t.installment.number}/${t.installment.total}` : null,
          categoryName: t.categoryId ? (categoryNames.get(t.categoryId) ?? null) : null,
          kind: t.kind,
          exists: existing.has(t.externalId),
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      bill:
        parsed.kind === "bill"
          ? {
              closeDate: billDates?.closeDate ?? "",
              dueDate: billDates?.dueDate ?? "",
              totalAmount: defaultBillTotal(prepared),
            }
          : null,
    };
    return { status: "preview", preview };
  } catch (error) {
    return toErrorState(error);
  }
}

const billFormSchema = z
  .object({
    closeDate: z.string().refine(isValidIsoDate, "Data de fechamento inválida"),
    dueDate: z.string().refine(isValidIsoDate, "Data de vencimento inválida"),
    totalAmount: z.string().transform((value, ctx) => {
      try {
        return parseMoney(value, ",");
      } catch {
        ctx.addIssue({ code: "custom", message: "Total da fatura inválido" });
        return z.NEVER;
      }
    }),
  })
  .refine((b) => b.closeDate <= b.dueDate, "O fechamento deve ser antes do vencimento");

async function confirmImport(formData: FormData): Promise<ImportState> {
  try {
    const { account, parsed, prepared } = await load(formData);

    let billId: string | null = null;
    if (parsed.kind === "bill") {
      const bill = billFormSchema.safeParse(Object.fromEntries(formData));
      if (!bill.success) throw new ImportError(bill.error.issues[0]?.message ?? "Dados da fatura inválidos");
      // neon-http has no interactive transactions. Bill first, then transactions: a failure in
      // between leaves at most an empty bill, and re-running the import completes it.
      const [row] = await db
        .insert(bills)
        .values({ accountId: account.id, ...bill.data })
        .onConflictDoUpdate({
          target: [bills.accountId, bills.dueDate],
          set: { closeDate: bill.data.closeDate, totalAmount: bill.data.totalAmount },
        })
        .returning({ id: bills.id });
      billId = row?.id ?? null;
    }

    let inserted = 0;
    for (let i = 0; i < prepared.length; i += INSERT_CHUNK) {
      const values = prepared.slice(i, i + INSERT_CHUNK).map((t) => ({
        accountId: account.id,
        externalId: t.externalId,
        date: t.date,
        amount: t.amount,
        description: t.description,
        normalizedDescription: t.normalizedDescription,
        categoryId: t.categoryId,
        kind: t.kind,
        billId,
        installmentNumber: t.installment?.number ?? null,
        installmentTotal: t.installment?.total ?? null,
        source: parsed.origin,
      }));
      const insert = db.insert(transactions).values(values);
      // Existing rows are never overwritten (manual categories stay); a bill import only links them.
      const rows = billId
        ? await insert
            .onConflictDoUpdate({
              target: [transactions.accountId, transactions.externalId],
              set: { billId: sql`excluded.bill_id` },
            })
            .returning({ isNew: sql<boolean>`xmax = 0` })
        : await insert.onConflictDoNothing().returning({ isNew: sql<boolean>`true` });
      inserted += rows.filter((r) => r.isNew).length;
    }

    await autoLinkBillPayments();
    await runTransferMatch();
    await runRecurringMatch();
    invalidate(SETUP);
    refresh();
    return { status: "done", inserted, skipped: prepared.length - inserted, linkedToBill: billId !== null };
  } catch (error) {
    return toErrorState(error);
  }
}

/** Single entry point so the form has one state: the last action wins (preview or confirm). */
export async function runImport(_prev: ImportState, formData: FormData): Promise<ImportState> {
  await requireSession();
  return formData.get("intent") === "confirm" ? confirmImport(formData) : previewImport(formData);
}
