import Link from "next/link";
import { formatBRL } from "@/lib/money";
import type { CategoryShare } from "../summary";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

type Props = {
  title: string;
  items: CategoryShare[];
  hrefFor: (categoryId: string | null) => string;
  empty: string;
};

/** Phone: name and amount, the bar underneath. From sm: one line, bar in the middle. */
const ROW = "grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-md px-2 py-1 text-sm sm:grid-cols-[minmax(6rem,10rem)_1fr_auto]";

function Dot({ color, small = false }: { color: string | null; small?: boolean }) {
  return (
    <span
      className={`shrink-0 rounded-full ${small ? "size-2" : "size-2.5"} ${color ? "" : "border border-faint"}`}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}

function Cells({ item, max, small = false }: { item: CategoryShare; max: number; small?: boolean }) {
  return (
    <>
      <span className={`flex min-w-0 items-center gap-2 ${small ? "text-soft" : ""}`}>
        <Dot color={item.color} small={small} />
        <span className={`truncate ${item.categoryId ? "" : "text-muted-foreground italic"}`}>{item.name}</span>
      </span>
      <span className="order-3 col-span-2 h-1.5 rounded-full bg-muted sm:order-none sm:col-span-1">
        <span
          className={`block h-1.5 rounded-full ${item.categoryId ? "bg-bar" : "bg-bar-muted"}`}
          style={{ width: `${Math.max((item.amount / max) * 100, 1)}%` }}
        />
      </span>
      <span className="text-right whitespace-nowrap tabular-nums">
        {formatBRL(item.amount)}
        <span className="ml-1.5 inline-block w-9 text-xs text-muted-foreground">{percent.format(item.share)}</span>
      </span>
    </>
  );
}

/**
 * A compact ranked list of one side of the month (the home shows entradas) by top-level category.
 * Subcategories stay folded inside their parent. Bars share one neutral ink; the category's
 * own color is the dot by its name, so identity never relies on color.
 */
export function CategoryBars({ title, items, hrefFor, empty }: Props) {
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  const max = items[0]?.amount ?? 1;
  return (
    <section className="min-w-0 space-y-2">
      <h2 className="flex items-baseline gap-2 text-lg font-semibold">
        {title}
        {total > 0 && <span className="text-sm font-normal text-muted-foreground tabular-nums">{formatBRL(total)}</span>}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-0.5">
          {items.map((item) =>
            item.children.length === 0 ? (
              <li key={item.categoryId ?? "none"}>
                <Link href={hrefFor(item.categoryId)} className={`${ROW} hover:bg-sunken`}>
                  <Cells item={item} max={max} />
                </Link>
              </li>
            ) : (
              <li key={item.categoryId ?? "none"}>
                <details className="group">
                  <summary className={`${ROW} cursor-pointer list-none hover:bg-sunken [&::-webkit-details-marker]:hidden`}>
                    <Cells item={item} max={max} />
                  </summary>
                  <ul className="mb-1 ml-4 space-y-0.5 border-l border-divider pl-2">
                    {item.children.map((child) => (
                      <li key={child.categoryId ?? "none"}>
                        <Link href={hrefFor(child.categoryId)} className={`${ROW} hover:bg-sunken`}>
                          <Cells item={child} max={item.amount} small />
                        </Link>
                      </li>
                    ))}
                    <li>
                      <Link href={hrefFor(item.categoryId)} className="px-2 text-xs text-muted-foreground underline">
                        ver transações de {item.name}
                      </Link>
                    </li>
                  </ul>
                </details>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
