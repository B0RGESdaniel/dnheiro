import Link from "next/link";
import { formatBRL } from "@/lib/money";
import type { CategoryShare } from "../summary";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

/** A category's monthly goal, shown next to its amount. */
export type BarGoal = { amount: number; missed: boolean };

type Props = {
  items: CategoryShare[];
  hrefFor: (categoryId: string | null) => string;
  empty: string;
  goals?: ReadonlyMap<string, BarGoal>;
};

/**
 * Ranked horizontal bars. Bars share one neutral ink (there can be 15+ categories, more
 * than any categorical palette can keep apart); the category's own color is a small dot
 * next to its name, and every row is direct-labeled, so identity never relies on color.
 */
export function CategoryBars({ items, hrefFor, empty, goals }: Props) {
  if (items.length === 0) return <p className="text-sm text-zinc-500">{empty}</p>;
  const max = items[0]?.amount ?? 1;

  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const goal = item.categoryId ? goals?.get(item.categoryId) : undefined;
        const label = `${item.name}: ${formatBRL(item.amount)}${goal ? ` de ${formatBRL(goal.amount)}` : ""} (${percent.format(item.share)})`;
        return (
          <li key={item.categoryId ?? "none"}>
            <Link
              href={hrefFor(item.categoryId)}
              title={label}
              aria-label={label}
              className="grid grid-cols-[minmax(8rem,12rem)_1fr_auto] items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-zinc-50"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className={`size-2.5 shrink-0 rounded-full ${item.color ? "" : "border border-zinc-400"}`}
                  style={item.color ? { backgroundColor: item.color } : undefined}
                />
                <span className={`truncate ${item.categoryId ? "" : "text-zinc-500 italic"}`}>{item.name}</span>
              </span>
              <span className="h-2 rounded-full bg-zinc-100">
                <span
                  className={`block h-2 rounded-full ${item.categoryId ? "bg-zinc-700" : "bg-zinc-400"}`}
                  style={{ width: `${Math.max((item.amount / max) * 100, 1)}%` }}
                />
              </span>
              <span className="text-right whitespace-nowrap tabular-nums">
                <span className={goal?.missed ? "text-red-700" : ""}>{formatBRL(item.amount)}</span>
                {goal && <span className="text-zinc-500"> de {formatBRL(goal.amount)}</span>}
                <span className="ml-2 inline-block w-10 text-zinc-500">{percent.format(item.share)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
