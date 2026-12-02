import "server-only";
import { and, asc, eq, gt, isNotNull } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, transactions } from "@/db/schema";
import { addMonths, todayInSaoPaulo, type IsoDate } from "@/lib/dates";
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

export type InstallmentPlanWithCard = InstallmentPlan & { account: { name: string; color: string } };

/** The purchases still being paid in installments, with their card. */
export async function listInstallmentPlansWithCard(): Promise<InstallmentPlanWithCard[]> {
  const [plans, cards] = await Promise.all([
    listInstallmentPlans(),
    db.select({ id: accounts.id, name: accounts.name, color: accounts.color }).from(accounts),
  ]);
  const byId = new Map(cards.map((a) => [a.id, a]));
  return plans.map((p) => ({ ...p, account: byId.get(p.accountId) ?? { name: "Cartão", color: "#71717a" } }));
}

/** The installments of one purchase already imported, first one first. */
export async function listPlanInstallments(
  plan: Pick<InstallmentPlan, "accountId" | "normalizedDescription" | "total" | "purchaseDate">,
): Promise<{ id: string; date: IsoDate; number: number; amount: number; description: string }[]> {
  const rows = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      number: transactions.installmentNumber,
      amount: transactions.amount,
      description: transactions.description,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, plan.accountId),
        eq(transactions.normalizedDescription, plan.normalizedDescription),
        eq(transactions.installmentTotal, plan.total),
      ),
    )
    .orderBy(asc(transactions.installmentNumber));
  // Same purchase: installment n is dated purchase + n − 1 months (as the plans are grouped).
  const month = plan.purchaseDate.slice(0, 7);
  return rows.flatMap((r) => (r.number !== null && addMonths(r.date, -(r.number - 1)).slice(0, 7) === month ? [{ ...r, number: r.number }] : []));
}
