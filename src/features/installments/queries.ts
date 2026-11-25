import "server-only";
import { and, gt, isNotNull } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { todayInSaoPaulo } from "@/lib/dates";
import { activeInstallmentPlans, type InstallmentPlan } from "./installments";

/** Purchases still being paid in installments. Deduped per request (page and cash-flow projection). */
export const listInstallmentPlans = cache(async (): Promise<InstallmentPlan[]> => {
  const rows = await db
    .select({
      accountId: transactions.accountId,
      date: transactions.date,
      amount: transactions.amount,
      description: transactions.description,
      normalizedDescription: transactions.normalizedDescription,
      categoryId: transactions.categoryId,
      installmentNumber: transactions.installmentNumber,
      installmentTotal: transactions.installmentTotal,
      billId: transactions.billId,
    })
    .from(transactions)
    .where(and(isNotNull(transactions.installmentNumber), gt(transactions.installmentTotal, 1)));
  return activeInstallmentPlans(
    rows.map(({ billId, installmentNumber, installmentTotal, ...r }) => ({
      ...r,
      installmentNumber: installmentNumber!,
      installmentTotal: installmentTotal!,
      billed: billId !== null,
    })),
    todayInSaoPaulo(),
  );
});
