import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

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
    <section aria-label={title} className={`min-w-0 rounded-2xl border border-border bg-card p-5 tabular-nums lg:px-7 lg:py-6 ${className ?? ""}`}>
      <div className="flex items-baseline gap-2">
        <h2 className="text-[15px] font-normal">{title}</h2>
        {basis && <span className="text-xs text-muted-foreground">{basis}</span>}
        {link && (
          <Link href={link.href} className="ml-auto flex items-center gap-0.5 text-[13px] text-muted-foreground hover:text-foreground">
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
