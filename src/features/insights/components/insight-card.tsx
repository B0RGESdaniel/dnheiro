import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Money } from "@/features/privacy/components/money";
import type { Insight } from "../rules";

/** A card of the page, as on Início: a title, what basis it uses, and a link to the screen behind it. */
export function InsightCard({
  title,
  basis,
  link,
  className,
  children,
}: {
  title: string;
  /** "competência", "caixa": which view of the money the card uses. */
  basis?: string;
  link?: { href: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={`card min-w-0 tabular-nums ${className ?? ""}`}>
      {/* On the phone the basis drops under the title, so the title and the link share one line. */}
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 className="t-section">{title}</h2>
        {basis && <span className="text-xs text-muted-foreground max-sm:order-last max-sm:basis-full">{basis}</span>}
        {link && (
          <Link
            href={link.href}
            className="relative ml-auto flex items-center gap-0.5 text-caption text-muted-foreground hover:text-foreground max-sm:after:absolute max-sm:after:-inset-x-2 max-sm:after:-inset-y-3.5"
          >
            {link.label}
            <ChevronRight aria-hidden className="size-3.5" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** A sentence under the chart that explains how to read it. */
export function CardNote({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-xs text-muted-foreground">{children}</p>;
}

/** The marks of a chart's series, when the chart alone doesn't name them. */
export function Legend({ items }: { items: { name: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={i.dashed ? "w-3.5 border-t-[1.5px] border-dashed" : "h-2 w-3 rounded-[2px]"}
            style={i.dashed ? { borderColor: i.color } : { background: i.color }}
          />
          {i.name}
        </li>
      ))}
    </ul>
  );
}

const DOT = { alert: "bg-negative", warn: "bg-warning", good: "bg-positive", info: "bg-primary" } as const;
// The dot's meaning, for screen readers.
const SEVERITY = { alert: "Alerta", warn: "Atenção", good: "Bom sinal", info: "Nota" } as const;

/** The card's automatic insights, beside the indicator they read: a dot in the severity's color. */
export function Insights({ items }: { items: Insight[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="mt-4 space-y-1.5 text-caption">
      {items.map((i, n) => (
        <li key={n} className="flex items-baseline gap-2">
          <span aria-hidden className={`size-1.5 shrink-0 translate-y-[-1px] rounded-full ${DOT[i.severity]}`} />
          <span>
            <span className="sr-only">{SEVERITY[i.severity]}: </span>
            {i.parts.map((p, k) => (typeof p === "string" ? p : <Money key={k} cents={p.cents} />))}
          </span>
        </li>
      ))}
    </ul>
  );
}
