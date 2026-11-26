import { formatBRL } from "@/lib/money";
import type { CapStatus } from "../progress";
import type { BudgetCap } from "../queries";

const TONE: Record<CapStatus, { bar: string; text: string }> = {
  over: { bar: "bg-red-600", text: "text-red-700" },
  "will-exceed": { bar: "bg-amber-500", text: "text-amber-800" },
  near: { bar: "bg-amber-500", text: "text-amber-800" },
  ok: { bar: "bg-zinc-700", text: "text-zinc-500" },
};

function statusText({ status, remaining }: BudgetCap["progress"]): string {
  switch (status) {
    case "over":
      return `estourou em ${formatBRL(-remaining)}`;
    case "will-exceed":
      return `vai estourar em ${formatBRL(-remaining)}`;
    case "near":
      return `perto do teto · sobra ${formatBRL(remaining)}`;
    case "ok":
      return `sobra ${formatBRL(remaining)}`;
  }
}

/** How a cap is going in the month: spent, still to fall, and what's left. */
export function CapProgressRow({ cap }: { cap: BudgetCap }) {
  const { actual, committed, status } = cap.progress;
  const amount = cap.value.amount;
  // The bar spans the cap or what passes it, whichever is larger; the cap is marked.
  const scale = Math.max(amount, actual + committed, 1);
  const pct = (v: number) => `${(v / scale) * 100}%`;
  const tone = TONE[status];

  return (
    <li className="space-y-1.5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: cap.color }} />
        <span className="flex-1 font-medium">{cap.name}</span>
        {cap.value.source === "month" && <span className="text-xs text-zinc-500">ajustado neste mês</span>}
        <span className="tabular-nums">
          {formatBRL(actual)} <span className="text-zinc-500">de {formatBRL(amount)}</span>
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
        <span className={`absolute inset-y-0 left-0 ${tone.bar}`} style={{ width: pct(actual) }} />
        {committed > 0 && (
          <span className={`absolute inset-y-0 ${tone.bar} opacity-35`} style={{ left: pct(actual), width: pct(committed) }} />
        )}
        {scale > amount && <span className="absolute inset-y-0 w-0.5 bg-zinc-900" style={{ left: pct(amount) }} />}
      </div>
      <p className={`text-xs ${tone.text}`}>
        {statusText(cap.progress)}
        {committed > 0 && <span className="text-zinc-500"> · inclui {formatBRL(committed)} de parcelas e fixos ainda previstos</span>}
      </p>
    </li>
  );
}
