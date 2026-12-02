import "server-only";
import { cache } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listCardOverviews } from "@/features/accounts/overview-queries";
import { chargeEntries } from "@/features/recurring/charges";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { daysBetween } from "@/features/recurring/schedule";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import {
  forecastCardBills,
  projectCashFlow,
  type BillForecast,
  type Projection,
  type ProjectionInput,
} from "./projection";

/** Today's data in the projection's shape. Its queries are shared with the sidebar and Contas (deduped per request). */
const loadProjectionInput = cache(async (): Promise<Omit<ProjectionInput, "horizonDays">> => {
  const today = todayInSaoPaulo();
  const [cards, accounts, recurring, installments, skipped] = await Promise.all([
    listCardOverviews(),
    listAccounts(),
    listRecurringExpenses(),
    listInstallmentPlans(),
    listRecurringSkips(),
  ]);

  return {
    today,
    accounts: accounts.map(({ id, name, color, type }) => ({ id, name, color, type })),
    cards: cards.flatMap((c) =>
      c.closingDay && c.dueDay
        ? [{ id: c.id, closingDay: c.closingDay, dueDay: c.dueDay, openAmount: c.openAmount, expectedClose: c.expectedClose, unpaid: c.unpaid }]
        : [],
    ),
    recurring: recurring.flatMap((r) => chargeEntries(r, skipped.get(r.id))),
    installments,
  };
});

/** What is committed from today until `until` (inclusive). */
export async function getCashFlow(until: IsoDate): Promise<Projection> {
  const input = await loadProjectionInput();
  const horizonDays = Math.max(0, daysBetween(input.today, until));
  return projectCashFlow({ ...input, horizonDays });
}

/** Upcoming bills of a card until `until`, or null when its closing and due days aren't set. */
export async function getCardForecast(cardId: string, until: IsoDate): Promise<BillForecast[] | null> {
  const input = await loadProjectionInput();
  const card = input.cards.find((c) => c.id === cardId);
  return card ? forecastCardBills(card, input, until) : null;
}

