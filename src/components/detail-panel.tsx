import { ChevronRight, X } from "lucide-react";
import { ColorDot } from "@/components/color-dot";
import { ColorPill } from "@/components/color-pill";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageStyle } from "@/components/page-style";
import { maskMoney } from "@/features/privacy/privacy";
import { formatBRL } from "@/lib/money";
import { formatShortDate, type IsoDate } from "@/lib/dates";
import { Money } from "@/features/privacy/components/money";
import type { MoneyFormat } from "@/features/privacy/privacy";
import { Button } from "@/components/ui/button";

const frame = (open: boolean) =>
  `flex flex-col bg-card max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[85vh] max-lg:rounded-t-xl max-lg:border max-lg:border-border max-lg:shadow-lg lg:fixed lg:inset-y-0 lg:right-0 lg:z-20 lg:w-(--detail-panel) lg:border-l lg:border-border ${open ? "" : "max-lg:hidden"}`;

/**
 * The right detail panel: from lg a full-height column on the window's right edge (the layout sets its width,
 * `--detail-panel`, and makes room for it),
 * below lg over the list from the bottom. Its header holds the title, actions and the close button; the body scrolls.
 * Without `children` it shows the empty state, and on the phone it stays hidden.
 */
export function DetailPanel({ title, actions, closeHref, hint, children }: { title?: ReactNode; actions?: ReactNode; closeHref: string; hint: string; children?: ReactNode }) {
  return (
    <PanelFrame open={!!children}>
      {children ? (
        <>
          <PanelHeader
            title={title}
            actions={actions}
            close={
              <Button variant="ghost" size="icon-xs" className="text-muted-foreground" asChild>
                <Link href={closeHref} scroll={false} aria-label="Fechar">
                  <X className="size-4" aria-hidden />
                </Link>
              </Button>
            }
          />
          <PanelBody>{children}</PanelBody>
        </>
      ) : (
        <PanelEmpty hint={hint} />
      )}
    </PanelFrame>
  );
}

/**
 * The panel's container; from lg it makes room for itself on the layout's right. An `overlay`
 * panel (Início's) takes no room: it opens over the page, with a shadow.
 */
const PANEL_ROOM = `@media (width >= 64rem) { [data-slot="sidebar-inset"] { padding-right: var(--detail-panel); } }`;

export function PanelFrame({ open, label = "Detalhes", overlay = false, children }: { open: boolean; label?: string; overlay?: boolean; children: ReactNode }) {
  return (
    <aside aria-label={label} className={`${frame(open)} ${overlay ? "lg:shadow-xl" : ""}`}>
      {overlay ? null : <PageStyle css={PANEL_ROOM} />}
      {children}
    </aside>
  );
}

/**
 * A page's loading state: the panel column stays in place while the data streams in, so it never
 * appears late like a drawer opening.
 */
export function LoadingWithPanel() {
  return (
    <>
      <p className="text-sm text-muted-foreground">Carregando…</p>
      <PanelFrame open={false}>{null}</PanelFrame>
    </>
  );
}

/** As tall as the top bar, so both lines meet. */
export function PanelHeader({ title, actions, close }: { title?: ReactNode; actions?: ReactNode; close?: ReactNode }) {
  return (
    <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-5 lg:px-7">
      <div className="min-w-0 flex-1 truncate font-medium">{title}</div>
      {actions}
      {close}
    </div>
  );
}

export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-6 pb-8 lg:px-7 lg:pt-7">{children}</div>;
}

export function PanelEmpty({ hint }: { hint: string }) {
  return (
    <div className="grid flex-1 place-items-center px-5 text-center lg:px-7">
      <div>
        <p className="font-medium">Selecione para ver detalhes</p>
        <p className="t-caption mt-1 text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}

/**
 * The top of every panel: the name on the left, centered on the figure on the right. Above the name only
 * the transaction's date (`kicker`); above the figure its label ("Gasto em dez"), below it one note. Nothing
 * here repeats a property.
 */
export function PanelTop({
  name,
  dot,
  kicker,
  label,
  figure,
  note,
}: {
  name: ReactNode;
  /** The item's color; null draws the hollow dot. */
  dot?: string | null;
  kicker?: ReactNode;
  label?: ReactNode;
  figure: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6">
      <p className="mb-1.5 text-xs text-muted-foreground">{kicker}</p>
      <p className="mb-1.5 text-right text-xs text-muted-foreground">{label}</p>
      <p className="t-title flex min-w-0 items-center gap-2">
        {dot !== undefined && <ColorDot color={dot} />}
        <span className="min-w-0 break-words">{name}</span>
      </p>
      <div className="t-figure-sm text-right whitespace-nowrap">{figure}</div>
      <span />
      <div className="mt-1.5 text-right text-xs whitespace-nowrap text-soft">{note}</div>
    </div>
  );
}

/**
 * A block of the panel body under a divider: the chart, the properties, a list. The title is for lists
 * ("Transações 14"), with a count and an optional link on the right.
 */
export function PanelSection({ title, count, aside, children }: { title?: string; count?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-6 border-t border-border pt-6">
      {title && (
        <h3 className="t-section mb-2 flex items-baseline justify-between gap-3">
          <span>
            {title} {count !== undefined && <span className="text-muted-foreground">{count}</span>}
          </span>
          {aside}
        </h3>
      )}
      {children}
    </section>
  );
}

/** The sentence under a chart, only when it says something the chart doesn't. */
export function PanelNote({ children }: { children: ReactNode }) {
  return <p className="t-caption mt-2.5 text-soft">{children}</p>;
}

/** The item's attributes: label on the left, value on the right. */
export function PanelProps({ children }: { children: ReactNode }) {
  return <dl className="-my-1 text-sm">{children}</dl>;
}

/**
 * One property. A value that edits is a select with `propTrigger`, or a button/link with `<PropValue edit>`;
 * a read-only one is plain text.
 */
export function PanelProp({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-9 grid-cols-[136px_minmax(0,1fr)] items-center">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 justify-end">{children}</dd>
    </div>
  );
}

/** A property's value; `edit` adds the chevron of something that opens. */
export function PropValue({ dot, muted = false, edit = false, children }: { dot?: string | null; muted?: boolean; edit?: boolean; children: ReactNode }) {
  return (
    <span className={`flex min-w-0 items-center gap-2 ${muted ? "text-muted-foreground" : ""}`}>
      {dot !== undefined && <ColorDot color={dot} />}
      <span className="truncate">{children}</span>
      {edit && <ChevronRight className="size-3.5 shrink-0 text-faint" aria-hidden />}
    </span>
  );
}

/** A select inside a property: no box, right-aligned, like a plain value. */
export const propTrigger =
  "h-8 w-auto max-w-full justify-end gap-1.5 border-0 bg-transparent px-0 text-sm shadow-none hover:text-foreground dark:bg-transparent dark:hover:bg-transparent data-[size=sm]:h-8";

/** A clickable property value (opens a dialog or a link). */
export const propButton = "-mr-0 flex min-w-0 items-center rounded-md text-sm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 outline-none";

export type PanelTxRow = {
  id: string;
  date: IsoDate;
  description: string;
  /** Signed cents: shown without sign, an income in green. */
  amount: number;
  /** Only where the list mixes categories (a group's panel). */
  category?: { name: string; color: string | null } | null;
  /** Muted text after the description ("3/10", "pendente"). */
  detail?: ReactNode;
  /** A control before the amount, e.g. shown on hover. */
  action?: ReactNode;
  /** Overrides the amount's color ("text-warning"). */
  amountClassName?: string;
  amountTitle?: string;
  /** A second line, only when the row needs one (a goal's withdrawal state). */
  sub?: ReactNode;
};

/** A panel's transactions, one line each: date, description, amount. */
export function PanelTxRows({ rows, empty, format = "brl" }: { rows: PanelTxRow[]; empty: string; format?: MoneyFormat }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="text-sm tabular-nums">
      {rows.map((t) => (
        <li key={t.id} className="group py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="w-11 shrink-0 text-xs text-muted-foreground">{formatShortDate(t.date)}</span>
            <span className="min-w-0 flex-1 truncate" title={t.description}>
              {t.description}
              {t.detail && <span className="ml-2 text-xs text-muted-foreground">{t.detail}</span>}
            </span>
            {t.category && (
              <span className="flex min-w-0 shrink text-xs">
                <ColorPill color={t.category.color}>{t.category.name}</ColorPill>
              </span>
            )}
            {t.action}
            <span className={`shrink-0 font-medium whitespace-nowrap ${t.amountClassName ?? (t.amount > 0 ? "text-positive" : "")}`} title={t.amountTitle}>
              <Money cents={Math.abs(t.amount)} format={format} />
            </span>
          </div>
          {t.sub && <div className="mt-1 pl-14 text-xs text-muted-foreground">{t.sub}</div>}
        </li>
      ))}
    </ul>
  );
}

/** Members shown by name and color only, as pills (a group's categories). */
export function PanelChips({ items }: { items: { id: string; name: string; color: string | null }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-2 gap-y-2 text-[13px]">
      {items.map((i) => (
        <li key={i.id} className="flex min-w-0">
          <ColorPill color={i.color}>{i.name}</ColorPill>
        </li>
      ))}
    </ul>
  );
}

/** The figure at the top's size, with the cents smaller. */
export function PanelFigure({ cents, className = "" }: { cents: number; className?: string }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <span className={className}>
      <span className="privacy:hidden">
        {text.slice(0, comma)}
        <span className="text-[17px] text-muted-foreground">{text.slice(comma)}</span>
      </span>
      <span className="hidden privacy:inline">{maskMoney(cents, "brl")}</span>
    </span>
  );
}

/** "R$ 3.802,07" at hero size, with the cents smaller. */
export function BigAmount({ cents, className = "" }: { cents: number; className?: string }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <p className={`t-figure mt-3 mb-2 ${className}`}>
      <span className="privacy:hidden">
        {text.slice(0, comma)}
        <span className="text-[24px] text-muted-foreground">{text.slice(comma)}</span>
      </span>
      <span className="hidden privacy:inline">{maskMoney(cents, "brl")}</span>
    </p>
  );
}

