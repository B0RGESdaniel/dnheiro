import Link from "next/link";
import { AccountName } from "@/features/accounts/components/account-name";
import { upcomingCycles } from "@/features/bills/cycles";
import { addDays, formatShortDate, type IsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { CardOverview } from "../overview-queries";

/**
 * Each card's current bills: closed ones still to pay, then the open one (purchases so far),
 * with its expected closing and due dates when the card has them.
 */
export function CurrentBills({ cards, today }: { cards: CardOverview[]; today: IsoDate }) {
  if (cards.length === 0) return <p className="text-xs text-muted-foreground">Nenhum cartão.</p>;
  return (
    <ul className="space-y-1.5">
      {cards.map((card) => {
        const cycle =
          card.closingDay && card.dueDay
            ? upcomingCycles({ closingDay: card.closingDay, dueDay: card.dueDay, expectedClose: card.expectedClose }, today, addDays(today, 70))[0]
            : undefined;
        return (
          <li key={card.id} className="space-y-0.5">
            <Link href={`/bills?card=${card.id}`} className="flex items-baseline gap-2 hover:underline">
              <AccountName name={card.name} color={card.color} className="flex-1" />
              <span className="tabular-nums">{formatBRL(card.openAmount)}</span>
            </Link>
            <p className="text-xs text-muted-foreground tabular-nums">
              aberta{cycle ? ` · fecha ${formatShortDate(cycle.close)} · vence ${formatShortDate(cycle.due)}` : ""}
              {card.pendingCount > 0 && ` · ${card.pendingCount} pendente${card.pendingCount > 1 ? "s" : ""}`}
            </p>
            {card.unpaid.map((bill) => (
              <p key={bill.id} className={`text-xs tabular-nums ${bill.overdue ? "text-negative" : "text-muted-foreground"}`}>
                fechada {formatBRL(bill.owed)} · {bill.overdue ? "venceu" : "vence"} {formatShortDate(bill.dueDate)}
              </p>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
