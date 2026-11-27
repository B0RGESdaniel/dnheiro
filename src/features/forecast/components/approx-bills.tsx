import Link from "next/link";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { ApproxBill } from "../cash";

/** "compras R$ 1.200 · parcelas R$ 340 · recorrentes R$ 55 · estimado R$ 900", leaving out what's zero. */
function partsNote(bill: ApproxBill): string {
  if (bill.closed) return "fechada";
  return (
    [
      ["compras", bill.parts.open],
      ["parcelas", bill.parts.installments],
      ["recorrentes", bill.parts.fixed],
      ["estimado", bill.parts.estimated],
    ] as const
  )
    .filter(([, value]) => value > 0)
    .map(([label, value]) => `${label} ${formatBRL(value)}`)
    .join(" · ");
}

/** The bills due in a month, with what each is made of. */
export function ApproxBillList({ bills }: { bills: ApproxBill[] }) {
  return (
    <ul className="divide-y divide-divider text-sm">
      {bills.map((b) => (
        <li
          key={`${b.cardId}-${b.due}`}
          className="grid grid-cols-[5rem_1fr_auto] items-baseline gap-x-3 gap-y-0.5 py-1.5 sm:grid-cols-[5rem_auto_1fr_7rem]"
        >
          <span className="text-muted-foreground tabular-nums">{formatIsoDate(b.due)}</span>
          <Link href={`/bills?card=${b.cardId}`} className="min-w-0 hover:underline">
            <AccountName name={b.name} color={b.color} />
          </Link>
          {/* Phone: the breakdown drops to a second line under the name. */}
          <span className="order-last col-span-2 col-start-2 text-xs text-muted-foreground tabular-nums sm:order-none sm:col-span-1 sm:col-start-auto">
            {partsNote(b)}
          </span>
          <span className="text-right tabular-nums">{formatBRL(b.total)}</span>
        </li>
      ))}
    </ul>
  );
}
