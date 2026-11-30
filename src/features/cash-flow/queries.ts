import "server-only";
import { cache } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { listOpenDebts } from "@/features/debts/queries";
import { listUpcomingPaychecks } from "@/features/income/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listBalances, listCardOverviews } from "@/features/month/overview-queries";
import { chargeEntries } from "@/features/recurring/charges";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { daysBetween } from "@/features/recurring/schedule";
import { addDays, todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import {
  forecastCardBills,
  projectCashFlow,
  type BillForecast,
  type Projection,
  type ProjectionInput,
} from "./projection";

export type CashFlow = Projection & { hasBalance: boolean };

/** How far ahead the paychecks are looked up: beyond any horizon the pages ask for. */
const PAYCHECK_LOOKAHEAD_DAYS = 120;

/** Today's data in the projection's shape. Its queries are shared with the month and cards pages (deduped per request). */
const loadProjectionInput = cache(async (): Promise<Omit<ProjectionInput, "horizonDays"> & { hasBalance: boolean }> => {
  const today = todayInSaoPaulo();
  const [balances, cards, accounts, recurring, installments, skipped, debts, paychecks] = await Promise.all([
    listBalances(),
    listCardOverviews(),
    listAccounts(),
    listRecurringExpenses(),
    listInstallmentPlans(),
    listRecurringSkips(),
    listOpenDebts(),
    listUpcomingPaychecks(today, addDays(today, PAYCHECK_LOOKAHEAD_DAYS)),
  ]);

  return {
    today,
    startBalance: balances.reduce((sum, b) => sum + b.balance, 0),
    hasBalance: balances.length > 0,
    accounts: accounts.map(({ id, name, color, type }) => ({ id, name, color, type })),
    cards: cards.flatMap((c) =>
      c.closingDay && c.dueDay
        ? [{ id: c.id, closingDay: c.closingDay, dueDay: c.dueDay, openAmount: c.openAmount, expectedClose: c.expectedClose, unpaid: c.unpaid }]
        : [],
    ),
    recurring: recurring.flatMap((r) => chargeEntries(r, skipped.get(r.id))),
    installments,
    debts: debts.map(({ name, direction, dueDate, remaining }) => ({ name, direction, dueDate, remaining })),
    paychecks,
  };
});

/** What is committed against the checking balance from today until `until` (inclusive). */
export async function getCashFlow(until: IsoDate): Promise<CashFlow> {
  const { hasBalance, ...input } = await loadProjectionInput();
  const horizonDays = Math.max(0, daysBetween(input.today, until));
  return { ...projectCashFlow({ ...input, horizonDays }), hasBalance };
}

/** Upcoming bills of a card until `until`, or null when its closing and due days aren't set. */
export async function getCardForecast(cardId: string, until: IsoDate): Promise<BillForecast[] | null> {
  const input = await loadProjectionInput();
  const card = input.cards.find((c) => c.id === cardId);
  return card ? forecastCardBills(card, input, until) : null;
}

