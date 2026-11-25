import "server-only";
import { db } from "@/db";
import { recurringSkips } from "@/db/schema";
import { listAccounts } from "@/features/accounts/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listBalances, listCardOverviews } from "@/features/month/overview-queries";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { projectCashFlow, type Horizon, type Projection } from "./projection";

export type CashFlow = Projection & { horizon: Horizon; hasBalance: boolean };

/** The projection from today's data. Its queries are shared with the month page (deduped per request). */
export async function getCashFlow(horizon: Horizon): Promise<CashFlow> {
  const [balances, cards, accounts, recurring, installments, skips] = await Promise.all([
    listBalances(),
    listCardOverviews(),
    listAccounts(),
    listRecurringExpenses(),
    listInstallmentPlans(),
    db.select({ expenseId: recurringSkips.recurringExpenseId, period: recurringSkips.period }).from(recurringSkips),
  ]);

  const skipped = new Map<string, string[]>();
  for (const s of skips) skipped.set(s.expenseId, [...(skipped.get(s.expenseId) ?? []), s.period]);

  const projection = projectCashFlow({
    today: todayInSaoPaulo(),
    horizonDays: horizon,
    startBalance: balances.reduce((sum, b) => sum + b.balance, 0),
    accounts: accounts.map(({ id, name, color, type }) => ({ id, name, color, type })),
    cards: cards.flatMap((c) =>
      c.closingDay && c.dueDay
        ? [{ id: c.id, closingDay: c.closingDay, dueDay: c.dueDay, openAmount: c.openAmount, expectedClose: c.expectedClose, unpaid: c.unpaid }]
        : [],
    ),
    recurring: recurring.map((r) => ({
      ...r,
      settledPeriods: new Set([...r.occurrences.map((o) => o.period), ...(skipped.get(r.id) ?? [])]),
    })),
    installments,
  });
  return { ...projection, horizon, hasBalance: balances.length > 0 };
}
