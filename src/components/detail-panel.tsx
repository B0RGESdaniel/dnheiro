import { X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageStyle } from "@/components/page-style";
import { maskMoney } from "@/features/privacy/privacy";
import { formatBRL } from "@/lib/money";

const frame = (open: boolean) =>
  `flex flex-col bg-card max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[85vh] max-lg:rounded-t-xl max-lg:border max-lg:border-border max-lg:shadow-lg lg:fixed lg:inset-y-0 lg:right-0 lg:z-20 lg:w-(--detail-panel) lg:border-l lg:border-border ${open ? "" : "max-lg:hidden"}`;

/**
 * The right detail panel: from lg a full-height column on the window's right edge (the layout sets its width,
 * `--detail-panel`, and makes room for it),
 * below lg over the list from the bottom. Its header holds the title, actions and the close button; the body scrolls.
 * Without `children` it shows the empty state, and on the phone it stays hidden.
 */
export function DetailPanel({ title, actions, closeHref, hint, children }: { title?: string; actions?: ReactNode; closeHref: string; hint: string; children?: ReactNode }) {
  return (
    <PanelFrame open={!!children}>
      {children ? (
        <>
          <PanelHeader
            title={title}
            actions={actions}
            close={
              <Link href={closeHref} scroll={false} className={closeClass} aria-label="Fechar">
                <X className="size-4" aria-hidden />
              </Link>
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

export const closeClass = "rounded-md p-1 text-muted-foreground hover:bg-sunken";

/** The bar's action button: edits and state changes of the selected item live here. */
export const panelActionClass = "btn-secondary px-2.5 py-1 text-[13px]";

/** As tall as the top bar, so both lines meet. */
export function PanelHeader({ title, actions, close }: { title?: ReactNode; actions?: ReactNode; close?: ReactNode }) {
  return (
    <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-5">
      <p className="flex-1 truncate font-medium">{title}</p>
      {actions}
      {close}
    </div>
  );
}

export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>;
}

export function PanelEmpty({ hint }: { hint: string }) {
  return (
    <div className="grid flex-1 place-items-center px-5 text-center">
      <div>
        <p className="font-medium">Selecione para ver detalhes</p>
        <p className="mt-1 text-[13px] text-muted-foreground">{hint}</p>
      </div>
    </div>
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
      <span className="privacy:hidden">
        {text.slice(0, comma)}
        <span className="text-xl font-normal text-muted-foreground">{text.slice(comma)}</span>
      </span>
      <span className="hidden privacy:inline">{maskMoney(cents, "brl")}</span>
    </p>
  );
}

