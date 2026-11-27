import Link from "next/link";
import type { CapStatus } from "@/features/budget/progress";
import type { BudgetCap } from "@/features/budget/queries";
import { formatBRL } from "@/lib/money";
import type { CategoryShare } from "../summary";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

const TONE: Record<CapStatus, { bar: string; text: string }> = {
  over: { bar: "bg-red-600", text: "text-red-700" },
  "will-exceed": { bar: "bg-amber-500", text: "text-amber-800" },
  near: { bar: "bg-amber-500", text: "text-amber-800" },
  ok: { bar: "bg-zinc-700", text: "text-zinc-500" },
};

function capStatus({ status, remaining }: BudgetCap["progress"]): string {
  switch (status) {
    case "over":
      return `estourou ${formatBRL(-remaining)}`;
    case "will-exceed":
      return `vai estourar ${formatBRL(-remaining)}`;
    case "near":
      return `perto · sobra ${formatBRL(remaining)}`;
    case "ok":
      return `sobra ${formatBRL(remaining)}`;
  }
}

type Row = {
  categoryId: string | null;
  name: string;
  color: string | null;
  amount: number;
  share: number;
  cap: BudgetCap | null;
  /** A subcategory, shown indented under its parent. */
  nested: boolean;
};

type Props = {
  items: CategoryShare[];
  caps: BudgetCap[];
  hrefFor: (categoryId: string | null) => string;
  empty: string;
};

/**
 * Spending by category, ranked, each top-level category followed by its subcategories. A
 * category with a cap shows its day-to-day spending against the cap (installments still to fall in a
 * lighter shade); the others share one neutral scale. The category's own color is the dot by
 * its name, so identity never relies on the bar's color.
 */
export function SpendingList({ items, caps, hrefFor, empty }: Props) {
  const capsById = new Map(caps.map((c) => [c.categoryId, c]));
  const capOf = (id: string | null) => (id ? (capsById.get(id) ?? null) : null);
  const groups: Row[][] = items.map((item) => [
    { ...item, cap: capOf(item.categoryId), nested: false },
    ...item.children.map((child) => ({ ...child, cap: capOf(child.categoryId), nested: true })),
  ]);
  // Capped categories with nothing spent yet still show: a subcategory under its parent when
  // the parent is listed, everything else after the rest.
  const listed = new Set(groups.flat().map((r) => r.categoryId));
  const unspent = (cap: BudgetCap, nested: boolean): Row => ({
    categoryId: cap.categoryId,
    name: nested ? cap.ownName : cap.name,
    color: cap.color,
    amount: 0,
    share: 0,
    cap,
    nested,
  });
  for (const cap of caps) {
    if (listed.has(cap.categoryId)) continue;
    const parentGroup = cap.parentId ? groups.find((g) => g[0]?.categoryId === cap.parentId) : undefined;
    if (parentGroup) parentGroup.push(unspent(cap, true));
    else groups.push([unspent(cap, false)]);
  }
  const rows = groups.flat();
  if (rows.length === 0) return <p className="text-sm text-zinc-500">{empty}</p>;
  const max = Math.max(...items.map((i) => i.amount), 1);

  return (
    <ul className="space-y-1">
      {rows.map((row) => (
        <li key={row.categoryId ?? "none"}>
          <Link
            href={hrefFor(row.categoryId)}
            className="grid grid-cols-[minmax(8rem,12rem)_1fr_auto] items-center gap-x-3 gap-y-0.5 rounded-md px-2 py-1.5 text-sm hover:bg-zinc-50 sm:grid-cols-[minmax(8rem,12rem)_1fr_9rem_10rem]"
          >
            <span className={`flex min-w-0 items-center gap-2 ${row.nested ? "pl-4 text-zinc-600" : ""}`}>
              <span
                className={`shrink-0 rounded-full ${row.nested ? "size-2" : "size-2.5"} ${row.color ? "" : "border border-zinc-400"}`}
                style={row.color ? { backgroundColor: row.color } : undefined}
              />
              <span className={`truncate ${row.categoryId ? "" : "text-zinc-500 italic"}`}>{row.name}</span>
            </span>
            {row.cap ? <CapBar cap={row.cap} /> : <PlainBar amount={row.amount} max={max} muted={!row.categoryId} />}
            {row.cap ? (
              <span
                className="text-right whitespace-nowrap tabular-nums"
                title={row.amount > row.cap.progress.actual ? `total da categoria ${formatBRL(row.amount)}, com recorrentes (fora do teto)` : undefined}
              >
                {formatBRL(row.cap.progress.actual)}
                <span className="text-zinc-500"> de {formatBRL(row.cap.value.amount)}</span>
              </span>
            ) : (
              <span className="text-right whitespace-nowrap tabular-nums">{formatBRL(row.amount)}</span>
            )}
            <span
              className={`col-span-3 text-xs whitespace-nowrap sm:col-span-1 sm:text-right ${row.cap ? TONE[row.cap.progress.status].text : "text-zinc-500"}`}
            >
              {row.cap ? capStatus(row.cap.progress) : percent.format(row.share)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function PlainBar({ amount, max, muted }: { amount: number; max: number; muted: boolean }) {
  return (
    <span className="h-2 rounded-full bg-zinc-100">
      <span
        className={`block h-2 rounded-full ${muted ? "bg-zinc-400" : "bg-zinc-700"}`}
        style={{ width: `${Math.max((amount / max) * 100, 1)}%` }}
      />
    </span>
  );
}

/** Spent and still committed against the cap; the cap is marked when spending passes it. */
function CapBar({ cap }: { cap: BudgetCap }) {
  const { actual, committed, status } = cap.progress;
  const amount = cap.value.amount;
  const scale = Math.max(amount, actual + committed, 1);
  const pct = (v: number) => `${(v / scale) * 100}%`;
  const tone = TONE[status];
  return (
    <span
      className="relative h-2 overflow-hidden rounded-full bg-zinc-100"
      title={committed > 0 ? `inclui ${formatBRL(committed)} de parcelas ainda previstas` : undefined}
    >
      <span className={`absolute inset-y-0 left-0 ${tone.bar}`} style={{ width: pct(actual) }} />
      {committed > 0 && <span className={`absolute inset-y-0 ${tone.bar} opacity-35`} style={{ left: pct(actual), width: pct(committed) }} />}
      {scale > amount && <span className="absolute inset-y-0 w-0.5 bg-zinc-900" style={{ left: pct(amount) }} />}
    </span>
  );
}
