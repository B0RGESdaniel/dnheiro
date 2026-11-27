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
        <li key={`${b.cardId}-${b.due}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5">
          <span className="w-20 text-muted-foreground tabular-nums">{formatIsoDate(b.due)}</span>
          <Link href={`/bills?card=${b.cardId}`} className="hover:underline">
            <AccountName name={b.name} color={b.color} />
          </Link>
          <span className="flex-1 text-xs text-muted-foreground tabular-nums">{partsNote(b)}</span>
          <span className="w-28 text-right tabular-nums">{formatBRL(b.total)}</span>
        </li>
      ))}
    </ul>
  );
}
