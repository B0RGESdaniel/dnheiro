import Link from "next/link";
import type { CardCycle } from "@/features/bills/cycles";
import { formatDateTime, formatShortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { AccountListItem } from "../queries";
import { AccountDialog } from "./account-form";

/** "#8c1fe5" darkened to `factor` of each channel, for the card's gradient. */
function shade(hex: string, factor: number): string {
  const channels = hex.slice(1).match(/../g) ?? [];
  return `#${channels.map((c) => Math.round(parseInt(c, 16) * factor).toString(16).padStart(2, "0")).join("")}`;
}

/** A credit card drawn as one, in the bank's color: the open bill up front, then the cycle dates. */
export function CreditCardTile({
  card,
  openAmount,
  purchaseCount,
  cycle,
}: {
  card: AccountListItem;
  /** Purchases not billed yet (positive cents). */
  openAmount: number;
  purchaseCount: number;
  cycle: CardCycle | null;
}) {
  const connected = card.source === "pluggy";
  const source = connected
    ? `Open Finance${card.providerUpdatedAt ? ` · lido ${formatDateTime(card.providerUpdatedAt)}` : ""}`
    : "Manual";

  return (
    <article
      aria-label={card.name}
      className="relative flex aspect-[1.586] w-[78%] max-w-64 shrink-0 snap-start flex-col rounded-[14px] px-4 py-3.5 text-white shadow-[0_1px_2px_rgb(0_0_0/0.12),0_10px_24px_-10px_rgb(0_0_0/0.45)] sm:w-60"
      style={{ backgroundImage: `linear-gradient(135deg, ${card.color}, ${shade(card.color, 0.55)})` }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(120%_80%_at_100%_0%,rgb(255_255_255/0.22),transparent_55%)]"
      />
      <p className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[13px] font-semibold">{card.name}</span>
        <span className="text-[17px] font-medium tabular-nums">{formatBRL(openAmount)}</span>
      </p>
      <p className="text-[11px] opacity-80">
        fatura atual · {purchaseCount} {purchaseCount === 1 ? "compra" : "compras"}
      </p>
      {cycle && (
        <p className="text-[11px] opacity-80">
          fecha {formatShortDate(cycle.close)} · vence {formatShortDate(cycle.due)}
        </p>
      )}
      <span aria-hidden className="mt-2.5 h-5 w-7 rounded-[5px] bg-linear-135 from-[#e9d8a6] to-[#b89b5e] opacity-90" />
      <p className="mt-auto truncate text-[10px] opacity-85">
        {card.institution} · {source}
      </p>
      <div className="relative mt-1.5 flex gap-1.5 text-[11px]">
        <Link href={`/transactions/bills?card=${card.id}`} className="rounded-full bg-white/18 px-2 py-0.5 hover:bg-white/28">
          Faturas ›
        </Link>
        <AccountDialog
          type="credit"
          account={card}
          trigger={
            <button type="button" className="rounded-full bg-white/18 px-2 py-0.5 hover:bg-white/28">
              Editar
            </button>
          }
        />
      </div>
    </article>
  );
}
