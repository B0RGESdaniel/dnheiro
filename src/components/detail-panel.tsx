import { X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatBRL } from "@/lib/money";

/**
 * The right detail panel: sticky beside the list from lg, over the list (from the bottom) below it.
 * Without `children` it shows the empty state, and on the phone it stays hidden.
 */
export function DetailPanel({ closeHref, hint, children }: { closeHref: string; hint: string; children?: ReactNode }) {
  return (
    <aside
      aria-label="Detalhes"
      className={`card max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[85vh] max-lg:overflow-y-auto max-lg:rounded-b-none max-lg:shadow-lg lg:sticky lg:top-4 ${children ? "" : "max-lg:hidden"}`}
    >
      {children ? (
        <>
          <Link href={closeHref} scroll={false} className="float-right -mt-1 -mr-1 rounded-md p-1 text-muted-foreground hover:bg-sunken" aria-label="Fechar">
            <X className="size-4" aria-hidden />
          </Link>
          {children}
        </>
      ) : (
        <div className="grid min-h-80 place-items-center text-center">
          <div>
            <p className="font-medium">Selecione para ver detalhes</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{hint}</p>
          </div>
        </div>
      )}
    </aside>
  );
}

/** A panel section under a divider, with its title and an optional link on the right. */
export function PanelSection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-4 border-t border-border pt-3.5">
      <h3 className="mb-2 flex items-baseline justify-between gap-3 text-[13px] text-soft">
        {title}
        {aside}
      </h3>
      {children}
    </section>
  );
}

/** "R$ 3.802,07" at hero size, with the cents smaller. */
export function BigAmount({ cents, className = "" }: { cents: number; className?: string }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <p className={`mt-2 mb-1 text-[34px] leading-tight font-medium tracking-tight tabular-nums ${className}`}>
      {text.slice(0, comma)}
      <span className="text-xl font-normal text-muted-foreground">{text.slice(comma)}</span>
    </p>
  );
}

