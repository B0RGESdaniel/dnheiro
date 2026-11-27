import "server-only";
import { cache } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { listOpenDebts } from "@/features/debts/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listBalances, listCardOverviews } from "@/features/month/overview-queries";
import { chargeEntries } from "@/features/recurring/charges";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { daysBetween } from "@/features/recurring/schedule";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import type { CashCard } from "@/features/forecast/cash";
import {
  forecastCardBills,
  projectCashFlow,
  type BillForecast,
  type Projection,
  type ProjectionInput,
} from "./projection";

export type CashFlow = Projection & { hasBalance: boolean };

/** Today's data in the projection's shape. Its queries are shared with the month and cards pages (deduped per request). */
const loadProjectionInput = cache(async (): Promise<Omit<ProjectionInput, "horizonDays"> & { hasBalance: boolean }> => {
  const [balances, cards, accounts, recurring, installments, skipped, debts] = await Promise.all([
    listBalances(),
    listCardOverviews(),
    listAccounts(),
    listRecurringExpenses(),
    listInstallmentPlans(),
    listRecurringSkips(),
    listOpenDebts(),
  ]);

  return {
    today: todayInSaoPaulo(),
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

/**
 * The cash side of the months ahead until `until`: today's checking balance, the dated
 * outflows off the cards (recurring items, debts I owe) and each card's known bills.
 */
export async function getCashBase(until: IsoDate): Promise<{
  hasBalance: boolean;
  today: IsoDate;
  startBalance: number;
  committed: { date: IsoDate; amount: number }[];
  cards: Omit<CashCard, "share">[];
}> {
  const { hasBalance, ...input } = await loadProjectionInput();
  const horizonDays = Math.max(0, daysBetween(input.today, until));
  const { events } = projectCashFlow({ ...input, horizonDays });
  const accountById = new Map(input.accounts.map((a) => [a.id, a]));
  return {
    hasBalance,
    today: input.today,
    startBalance: input.startBalance,
    committed: events.filter((e) => e.kind === "recurring" || e.kind === "debt").map((e) => ({ date: e.date, amount: -e.amount })),
    cards: input.cards.map((card) => ({
      id: card.id,
      name: accountById.get(card.id)?.name ?? "Cartão",
      color: accountById.get(card.id)?.color ?? "#a1a1aa",
      bills: forecastCardBills(card, input, until),
      unpaid: card.unpaid.filter((b) => b.dueDate <= until),
    })),
  };
}
