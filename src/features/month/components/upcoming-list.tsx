import Link from "next/link";
import { AccountName } from "@/features/accounts/components/account-name";
import type { BillParts, CashFlowEvent, Projection } from "@/features/cash-flow/projection";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

/** "atual R$ 1.200 · parcelas R$ 340 · fixos R$ 55", leaving out what's zero. */
function partsNote(parts: BillParts): string {
  return [
    ["atual", parts.open],
    ["parcelas", parts.installments],
    ["recorrentes", parts.fixed],
  ]
    .filter(([, value]) => Number(value) > 0)
    .map(([label, value]) => `${label} ${formatBRL(Number(value))}`)
    .join(" · ");
}

const BILL_KINDS = new Set<CashFlowEvent["kind"]>(["bill", "open-bill", "future-bill"]);

/** Bills link to their card. */
function EventLabel({ event }: { event: CashFlowEvent }) {
  if (!event.account) return event.label;
  const name = <AccountName name={event.label} color={event.account.color} />;
  if (!BILL_KINDS.has(event.kind)) return name;
  return (
    <Link href={`/bills?card=${event.account.id}`} className="hover:underline">
      {name}
    </Link>
  );
}

/** What's still to leave the checking accounts, oldest first, with the balance after each one. */
export function UpcomingList({ events }: Pick<Projection, "events">) {
  return (
    <ul className="divide-y divide-divider border-y border-border text-sm">
      {events.map((e, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span className="w-20 text-muted-foreground tabular-nums">{formatIsoDate(e.date)}</span>
          <span className="min-w-0 flex-1">
            <EventLabel event={e} />
            {e.parts && <span className="ml-2 text-xs text-muted-foreground">{partsNote(e.parts)}</span>}
            {e.late && <span className="ml-2 rounded bg-negative-soft px-1.5 py-0.5 text-xs text-negative">atrasado</span>}
          </span>
          <span className="w-28 text-right tabular-nums">{formatBRL(e.amount)}</span>
          <span className={`w-28 text-right tabular-nums ${e.balance < 0 ? "text-negative" : "text-muted-foreground"}`} title="Saldo depois">
            {formatBRL(e.balance)}
          </span>
        </li>
      ))}
    </ul>
  );
}
