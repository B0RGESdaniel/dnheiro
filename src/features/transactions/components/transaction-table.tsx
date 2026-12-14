"use client";

import { useTable, type RowSelectionState } from "@tanstack/react-table";
import { useEffect, useRef, useState, useTransition, type MouseEvent, type PointerEvent } from "react";
import { Check, CircleCheck, Ellipsis, Shapes, Tag, X, type LucideIcon } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { BottomSheet, SheetBar, SheetOptionList, SheetScroll } from "@/components/bottom-sheet";
import { MORE_ROW } from "@/components/more-row";
import { useConfirm } from "@/components/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { MoreButton } from "@/components/more-button";
import { Button } from "@/components/ui/button";
import { OptionSelect } from "@/components/option-select";
import { Checkbox } from "@/components/ui/checkbox";
import { SplitDialog } from "@/features/splits/components/split-dialog";
import { bulkUpdateTransactions, markReviewed, markUnreviewed, type BulkChange, type BulkTarget } from "../actions";
import { KIND_LABELS, TRANSACTION_KINDS, isTransactionKind } from "../kind";
import type { TransactionListItem } from "../queries";
import { MakeRecurring } from "./make-recurring";
import { toastWithUndo } from "./undo-toast";
import { toast } from "sonner";
import { columns, dayLabel, features, type CategoryOption, type TransactionTableRow } from "./transaction-columns";
import { TransactionPanel, type PanelOptions } from "./transaction-panel";
import { ColorDot } from "@/components/color-dot";
import { ColorPill } from "@/components/color-pill";
import { useHeaderLead } from "@/components/header-lead";
import { PanelEmpty, PanelFrame } from "@/components/detail-panel";
import { Money } from "@/features/privacy/components/money";

type Props = PanelOptions & {
  rows: TransactionListItem[];
  /** Matching transactions on every page. */
  total: number;
  /** Current filters as a query string, for "select all matching". */
  search: string;
};

const getRowId = (tx: TransactionListItem) => tx.id;

/**
 * The transactions grouped by day. A click opens the side panel with every decision about one
 * transaction; the checkboxes select several for the bar on top. Key it by filters and page: the
 * selection never outlives the rows it was made on.
 */
export function TransactionTable({ rows, total, search, ...options }: Props) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [allMatching, setAllMatching] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // The row as it was when opened: if a filter drops it once decided, the panel stays.
  const [opened, setOpened] = useState<TransactionListItem | null>(null);
  const [splitting, setSplitting] = useState<string | null>(null);
  const table = useTable({
    features,
    columns,
    data: rows,
    getRowId,
    state: { rowSelection },
    onRowSelectionChange: (updater) => {
      setAllMatching(false);
      setRowSelection(updater);
    },
  });

  const open = openId ? (rows.find((r) => r.id === openId) ?? opened) : null;
  useEffect(() => {
    if (!openId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openId]);

  function show(tx: TransactionListItem | null) {
    setOpenId(tx?.id ?? null);
    setOpened(tx);
  }

  const selectedIds = table.getSelectedRowIds();
  const pageSelected = table.getIsAllRowsSelected();
  function clear() {
    setAllMatching(false);
    setRowSelection({});
  }

  // On the phone a long press starts selecting: taps then check rows, and the top bar counts them.
  const isMobile = useIsMobile();
  const selecting = isMobile && selectedIds.length > 0;

  // "Select the page" sits in the top bar, before the title; on the phone, the selection covers the top bar.
  useHeaderLead(
    selecting ? (
      <div className="absolute inset-0 z-10 flex items-center gap-1 bg-background pr-2 pl-1">
        <Button variant="ghost" size="icon" onClick={clear} aria-label="Sair da seleção">
          <X className="size-5" aria-hidden />
        </Button>
        <span className="mr-auto text-[17px] font-semibold tabular-nums">
          {allMatching ? total : selectedIds.length} {(allMatching ? total : selectedIds.length) === 1 ? "selecionada" : "selecionadas"}
        </span>
        <Button variant="ghost" className="text-primary" onClick={() => (pageSelected ? clear() : table.toggleAllRowsSelected(true))}>
          {pageSelected ? "Nenhuma" : "Todas"}
        </Button>
      </div>
    ) : (
      <Checkbox
        aria-label="Selecionar a página"
        title="Selecionar a página · Shift+clique numa linha seleciona um intervalo"
        checked={pageSelected || (table.getIsSomeRowsSelected() && "indeterminate")}
        onCheckedChange={(value) => table.toggleAllRowsSelected(!!value)}
        className="max-md:hidden"
      />
    ),
  );


  return (
    <div className="space-y-2">
      {pageSelected && total > rows.length && (
        <p className="rounded-md bg-sunken px-3 py-2 text-sm">
          {allMatching ? (
            <>
              Todas as {total} transações do filtro estão selecionadas.{" "}
              <Button variant="link" onClick={clear} className="font-normal text-foreground underline">
                Limpar seleção
              </Button>
            </>
          ) : (
            <>
              As {rows.length} desta página estão selecionadas.{" "}
              <Button variant="link" onClick={() => setAllMatching(true)} className="font-normal text-foreground underline">
                Selecionar todas as {total} do filtro
              </Button>
            </>
          )}
        </p>
      )}

      <div className="grid items-start gap-4">
        <div className="flat">
          {[...byDay(table.getRowModel().rows)].map(([date, dayRows], i) => (
            <section key={date} aria-label={dayLabel(date)}>
              <h4 className={`flex items-baseline justify-between px-4 ${i === 0 ? "pt-0" : "pt-7"} pb-2 text-sm font-semibold text-muted-foreground tabular-nums`}>
                <span className="first-letter:uppercase">{dayLabel(date)}</span>
                <span className="text-caption font-normal"><Money cents={dayRows.reduce((sum, r) => (r.original.kind === "transfer" ? sum : sum + r.original.amount), 0)} /></span>
              </h4>
              <ul className="divide-y divide-divider">
                {dayRows.map((row) => (
                  <TransactionRow
                    key={row.id}
                    row={row}
                    categories={options.categories}
                    open={row.id === openId}
                    onOpen={() => show(row.id === openId ? null : row.original)}
                    touch={isMobile}
                    selecting={selecting}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
        {/* Always on the right edge from lg, with the empty state; on the phone it opens over the list with a row. */}
        <PanelFrame open={!!open} label="Detalhe da transação" onClose={() => show(null)}>
          {open ? (
            <TransactionPanel
              key={open.id}
              tx={open}
              options={options}
              onClose={() => show(null)}
              onNext={() => show(null)}
              onSplit={setSplitting}
            />
          ) : (
            <PanelEmpty hint="Clique numa transação para mudar a categoria, a tag, o recorrente ou dividir." />
          )}
        </PanelFrame>
      </div>

      {/* After the list: it floats at the bottom of the window while there is list below. */}
      <BulkBar
        count={allMatching ? total : selectedIds.length}
        target={allMatching ? { kind: "filters", search } : { kind: "ids", ids: selectedIds }}
        total={total}
        options={options}
        selectedRows={rows.filter((r) => rowSelection[r.id])}
        phone={isMobile}
        onDone={clear}
        onSplit={setSplitting}
      />

      <SplitDialog transactionId={splitting} onClose={() => setSplitting(null)} />
    </div>
  );
}

/** Rows by date, in list order. */
function byDay(rows: TransactionTableRow[]): Map<string, TransactionTableRow[]> {
  const days = new Map<string, TransactionTableRow[]>();
  for (const row of rows) days.set(row.original.date, [...(days.get(row.original.date) ?? []), row]);
  return days;
}

function TransactionRow({
  row,
  categories,
  open,
  onOpen,
  touch,
  selecting,
}: {
  row: TransactionTableRow;
  categories: CategoryOption[];
  open: boolean;
  onOpen: () => void;
  /** On the phone: a long press selects the row. */
  touch: boolean;
  /** On the phone, with rows selected: a tap checks the row instead of opening it. */
  selecting: boolean;
}) {
  const tx = row.original;
  const selected = row.getIsSelected();
  const toggle = () => row.getToggleSelectedHandler()({ target: { checked: !selected }, shiftKey: false });
  const longPress = useLongPress(() => !selected && toggle(), touch);
  const category = categories.find((c) => c.id === tx.categoryId);
  const muted = tx.kind === "transfer" || (tx.settles !== null && tx.settles.amount >= tx.amount);

  return (
    <li className={`flex items-center gap-3 px-4 hover:bg-brand-soft/50 ${open ? "bg-brand-soft hover:bg-brand-soft" : row.getIsSelected() ? "bg-sunken" : ""}`}>
      <Checkbox
        aria-label={`Selecionar ${tx.description}`}
        checked={selected}
        onClick={(e) => row.getToggleSelectedHandler()({ target: { checked: !selected }, shiftKey: e.shiftKey })}
        className="max-md:hidden"
      />
      <button
        type="button"
        {...longPress.handlers}
        onClick={() => {
          if (longPress.takeFired()) return;
          if (selecting) toggle();
          else onOpen();
        }}
        aria-expanded={selecting ? undefined : open}
        aria-pressed={selecting ? selected : undefined}
        // Beside the panel (from lg) the account column gives way. On the phone, held: sinks a little, no text callout.
        className={`grid min-w-0 flex-1 ${selecting ? "grid-cols-[1.375rem_minmax(0,1fr)_auto]" : "grid-cols-[0.5rem_minmax(0,1fr)_auto]"} items-center gap-x-3 gap-y-0.5 py-2.5 text-left text-sm md:grid-cols-[0.5rem_minmax(0,1fr)_10rem_8rem_7rem] lg:grid-cols-[0.5rem_minmax(0,1fr)_9rem_7rem] max-md:transition-transform max-md:select-none max-md:[-webkit-touch-callout:none] max-md:active:scale-[0.985]`}
      >
        {selecting ? (
          <span
            aria-hidden
            className={`grid size-5.5 place-items-center rounded-full border-[1.5px] ${selected ? "border-primary bg-primary text-primary-foreground" : "border-faint"}`}
          >
            {selected && <Check className="size-3.5" strokeWidth={3} />}
          </span>
        ) : (
          <span aria-label={tx.reviewed ? undefined : "A revisar"} className={`size-2 rounded-full ${tx.reviewed ? "" : "bg-primary"}`} />
        )}
        <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          <span className="truncate">{tx.description}</span>
          <Badges tx={tx} />
        </span>
        <span className="col-start-2 row-start-2 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:col-start-auto md:row-start-auto md:text-caption">
          {tx.kind === "regular" ? (
            <ColorPill color={category?.color}>{category?.name ?? "Sem categoria"}</ColorPill>
          ) : (
            <span className="truncate">{tx.kind === "transfer" ? transferLabel(tx) : "Renda"}</span>
          )}
        </span>
        <span className="hidden min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:max-lg:flex">
          <ColorDot color={tx.accountColor} className="size-1.5" />
          <span className="truncate">{tx.accountName}</span>
        </span>
        <span
          className={`col-start-3 row-span-2 row-start-1 text-right font-semibold tabular-nums md:col-start-auto md:row-span-1 md:row-start-auto ${
            muted ? "text-muted-foreground" : tx.amount > 0 ? "text-positive" : ""
          }`}
        >
          <Money cents={tx.amount} />
        </span>
      </button>
    </li>
  );
}

const LONG_PRESS_MS = 500;

/** A held touch (not a mouse) that doesn't move: fires once, and the click that ends it is swallowed (takeFired). */
function useLongPress(onLongPress: () => void, enabled: boolean) {
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  };
  const handlers = enabled
    ? {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          if (e.pointerType === "mouse") return;
          fired.current = false;
          origin.current = { x: e.clientX, y: e.clientY };
          timer.current = window.setTimeout(() => {
            timer.current = null;
            fired.current = true;
            if ("vibrate" in navigator) navigator.vibrate(10);
            onLongPress();
          }, LONG_PRESS_MS);
        },
        // A scroll cancels the pointer; a small drag before it does too.
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
          if (origin.current && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 10) cancel();
        },
        onPointerUp: cancel,
        onPointerCancel: cancel,
        onPointerLeave: cancel,
        onContextMenu: (e: MouseEvent<HTMLElement>) => e.preventDefault(),
      }
    : {};
  return {
    handlers,
    takeFired: () => {
      const was = fired.current;
      fired.current = false;
      return was;
    },
  };
}

function transferLabel(tx: TransactionListItem): string {
  if (tx.paysBill) return "pagamento de fatura";
  return tx.peerAccountName ? `transferência ${tx.amount < 0 ? "→" : "←"} ${tx.peerAccountName}` : "transferência";
}

const badge = "shrink-0 rounded-md bg-muted px-1.5 text-xs whitespace-nowrap text-soft";

function Badges({ tx }: { tx: TransactionListItem }) {
  return (
    <>
      {tx.installment && <span className={badge}>{tx.installment}</span>}
      {tx.isPending && (
        <span className={badge} title="Ainda não confirmada pelo banco: pode mudar até a fatura fechar">
          pendente
        </span>
      )}
      {tx.recurringName && (
        <span className={badge} title={`Ocorrência de ${tx.recurringName}`}>
          recorrente
        </span>
      )}
      {tx.project && (
        <span className={`${badge} inline-flex items-center gap-1 rounded-full`}>
          <ColorDot color={tx.project.color} className="size-1.5" />
          {tx.project.name}
        </span>
      )}
      {tx.split && (
        <span className={`${badge} bg-positive-soft text-positive`} title="Dividida: conta só a sua parte">
          {tx.split.received >= tx.split.expected || tx.split.closed ? "dividida" : <>a receber <Money cents={tx.split.expected - tx.split.received} /></>}
        </span>
      )}
      {tx.settles && (
        <span className={badge} title="Abate uma despesa dividida: essa parte não conta como receita">
          acerto
        </span>
      )}
    </>
  );
}

function BulkBar({
  count,
  target,
  total,
  options,
  selectedRows,
  phone,
  onDone,
  onSplit,
}: {
  count: number;
  target: BulkTarget;
  total: number;
  options: PanelOptions;
  /** Selected rows on this page (empty in "all matching" mode). */
  selectedRows: TransactionListItem[];
  /** Four big targets over the tab bar; the pickers open in sheets. */
  phone: boolean;
  onDone: () => void;
  onSplit: (transactionId: string) => void;
}) {
  const { categories, projects, accounts } = options;
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();
  // One menu at a time: the bar sits outside the modal layer, so opening another wouldn't close the first.
  const [openMenu, setOpenMenu] = useState<"category" | "tag" | "kind" | "more" | null>(null);
  const menu = (name: NonNullable<typeof openMenu>) => ({
    open: openMenu === name,
    onOpenChange: (open: boolean) => setOpenMenu((current) => (open ? name : current === name ? null : current)),
  });

  const [single] = selectedRows;
  const splittable = selectedRows.length === 1 && single && single.amount < 0 && single.kind === "regular" ? single : null;
  const unreviewed = selectedRows.filter((r) => !r.reviewed).map((r) => r.id);
  const reviewed = selectedRows.filter((r) => r.reviewed).map((r) => r.id);
  const shared = new Set(selectedRows.map((r) => r.categoryId));
  const [onlyCategory] = shared;

  function done(text: string) {
    onDone();
    toast(text);
  }

  /** The toast's title for a bulk change: what it set when it set one thing. */
  function bulkTitle(change: BulkChange, updated: number): string {
    if (updated === 0) return "Nenhuma transação alterada";
    const n = `${updated} ${updated === 1 ? "transação" : "transações"}`;
    const fields = [change.categoryId, change.projectId, change.kind].filter((v) => v !== undefined).length;
    if (fields > 1) return `${n} ${updated === 1 ? "alterada" : "alteradas"}`;
    if (change.categoryId !== undefined) {
      const name = categories.find((c) => c.id === change.categoryId)?.name;
      return name ? `${n} em ${name}` : `${n} sem categoria`;
    }
    if (change.projectId !== undefined) {
      const name = projects.find((p) => p.id === change.projectId)?.name;
      return name ? `${n} com a tag ${name}` : `${n} sem tag`;
    }
    const marked = updated === 1 ? "marcada" : "marcadas";
    return `${n} ${marked} como ${change.kind ? KIND_LABELS[change.kind].toLowerCase() : ""}`.trimEnd();
  }

  /** Picking in a select applies it right away. */
  async function apply(change: BulkChange) {
    if (
      target.kind === "filters" &&
      !(await confirm({ title: `Aplicar a todas as ${total} transações do filtro?`, description: "Inclui as das outras páginas.", action: "Aplicar" }))
    )
      return;
    startTransition(async () => {
      const result = await bulkUpdateTransactions(target, change);
      if (!result.ok) return void toast.error(result.message);
      onDone();
      toastWithUndo({ title: bulkTitle(change, result.updated), undo: result.undo });
    });
  }

  function review() {
    startTransition(async () => {
      const result = await markReviewed(unreviewed);
      if (!result.ok) return void toast.error(result.message);
      done(`${result.confirmed} ${result.confirmed === 1 ? "revisada" : "revisadas"}`);
    });
  }

  function reopen() {
    startTransition(async () => {
      const result = await markUnreviewed(reviewed);
      if (!result.ok) return void toast.error(result.message);
      done(`${result.reopened} ${result.reopened === 1 ? "voltou" : "voltaram"} para A revisar`);
    });
  }

  const more = (makeRecurring?: { onClick: () => void; disabled: boolean }) =>
    (makeRecurring || splittable) && (
      <DropdownMenu {...menu("more")}>
        <MoreButton disabled={pending} />
        <DropdownMenuContent align="end" className="min-w-48">
          {makeRecurring && (
            <DropdownMenuItem onSelect={makeRecurring.onClick} disabled={makeRecurring.disabled} title="Criar um recorrente (despesa ou entrada) a partir destas ocorrências">
              Tornar recorrente
            </DropdownMenuItem>
          )}
          {splittable && (
            <DropdownMenuItem onSelect={() => onSplit(splittable.id)} title="Rateio, reembolso ou estorno: conta só a sua parte">
              {splittable.split ? "Editar divisão" : "Dividir"}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );

  if (phone) {
    const pick = (run: () => void) => {
      setOpenMenu(null);
      run();
    };
    const sheet = (name: "category" | "tag" | "more") => ({ open: openMenu === name, onOpenChange: (open: boolean) => setOpenMenu(open ? name : null) });
    const phoneBar = (makeRecurring?: { onClick: () => void; disabled: boolean }) => (
      <>
        {count > 0 && (
          <div className="pointer-events-auto grid grid-cols-4 rounded-2xl border border-input bg-popover p-1.5 shadow-lg">
            <BarAction icon={Shapes} label="Categoria" onClick={() => setOpenMenu("category")} disabled={pending} />
            <BarAction icon={Tag} label="Tag" onClick={() => setOpenMenu("tag")} disabled={pending} />
            <BarAction icon={CircleCheck} label="Revisar" onClick={review} disabled={pending || unreviewed.length === 0} />
            <BarAction icon={Ellipsis} label="Mais" onClick={() => setOpenMenu("more")} disabled={pending} />
          </div>
        )}
        <BottomSheet title="Categoria para as selecionadas" {...sheet("category")}>
          <SheetBar title="Categoria" />
          <SheetOptionList
            label="Categoria"
            options={categories.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
            extra={[{ id: NONE, name: "Sem categoria", color: null }]}
            pill
            selected={[]}
            onPick={(id) => pick(() => apply({ categoryId: id === NONE ? null : id }))}
          />
        </BottomSheet>
        <BottomSheet title="Tag para as selecionadas" {...sheet("tag")}>
          <SheetBar title="Tag" />
          <SheetOptionList
            label="Tag"
            options={projects.map((p) => ({ id: p.id, name: p.name, color: p.color }))}
            extra={[{ id: NONE, name: "Sem tag", color: null }]}
            selected={[]}
            onPick={(id) => pick(() => apply({ projectId: id === NONE ? null : id }))}
          />
        </BottomSheet>
        <BottomSheet title="Mais ações" {...sheet("more")}>
          <SheetScroll>
            <p className="px-5 pt-1 pb-1 text-xs text-muted-foreground">Marcar como</p>
            {TRANSACTION_KINDS.map((k) => (
              <button key={k} type="button" className={MORE_ROW} onClick={() => pick(() => apply({ kind: k }))}>
                {KIND_LABELS[k]}
              </button>
            ))}
            <div className="mx-5 my-1.5 h-px bg-input" />
            {makeRecurring && (
              <button type="button" className={MORE_ROW} disabled={makeRecurring.disabled} onClick={() => pick(makeRecurring.onClick)}>
                Tornar recorrente
              </button>
            )}
            {splittable && (
              <button type="button" className={MORE_ROW} onClick={() => pick(() => onSplit(splittable.id))}>
                {splittable.split ? "Editar divisão" : "Dividir"}
              </button>
            )}
            {reviewed.length > 0 && (
              <button type="button" className={MORE_ROW} onClick={() => pick(reopen)}>
                Desfazer revisão
              </button>
            )}
          </SheetScroll>
        </BottomSheet>
      </>
    );

    return (
      <div className="pointer-events-none sticky bottom-[calc(var(--bottom-chrome)+0.75rem)] z-20">
        {target.kind === "ids" ? (
          <MakeRecurring ids={target.ids} categoryId={shared.size === 1 ? (onlyCategory ?? null) : null} accounts={accounts} categories={categories} onDone={() => done("Recorrente criado em Recorrentes")}>
            {phoneBar}
          </MakeRecurring>
        ) : (
          phoneBar()
        )}
      </div>
    );
  }

  return (
    <div className="pointer-events-none sticky bottom-[max(1.5rem,calc(var(--bottom-chrome)+0.75rem))] z-20 flex flex-col items-center gap-2">
      {count > 0 && (
        <div className="pointer-events-auto flex w-fit max-w-full flex-wrap items-center gap-2 rounded-xl border border-border bg-popover px-2 py-2 text-sm shadow-lg">
          <Button size="icon-sm" variant="ghost" onClick={onDone} disabled={pending} aria-label="Limpar seleção" title="Limpar seleção">
            <X aria-hidden />
          </Button>
          <span className="mr-1 font-medium">
            {count} {count === 1 ? "selecionada" : "selecionadas"}
          </span>
          {/* Always "": the trigger shows its name, and picking applies. null is "Sem categoria"/"Sem tag". */}
          <OptionSelect
            aria-label="Categoria para as selecionadas"
            size="sm"
            className="w-40"
            value=""
            placeholder="Categoria"
            {...menu("category")}
            onValueChange={(v) => apply({ categoryId: v })}
            disabled={pending}
            noneLabel="Sem categoria"
            colored
            pill
            searchable
            options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
          />
          <OptionSelect
            aria-label="Tag para as selecionadas"
            size="sm"
            className="w-32"
            value=""
            placeholder="Tag"
            {...menu("tag")}
            onValueChange={(v) => apply({ projectId: v })}
            disabled={pending}
            noneLabel="Sem tag"
            colored
            options={projects.map((p) => ({ value: p.id, label: p.name, color: p.color }))}
          />
          <OptionSelect
            aria-label="Tipo para as selecionadas"
            title="Renda só vale para entradas e tira a categoria; pagamentos de fatura não são alterados."
            size="sm"
            className="w-32"
            value=""
            placeholder="Tipo"
            {...menu("kind")}
            onValueChange={(v) => v && isTransactionKind(v) && apply({ kind: v })}
            disabled={pending}
            options={TRANSACTION_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          />
          {unreviewed.length > 0 ? (
            <Button size="sm" variant="outline" onClick={review} disabled={pending}>
              Revisar
            </Button>
          ) : (
            reviewed.length > 0 && (
              <Button size="sm" variant="outline" onClick={reopen} disabled={pending}>
                Desfazer revisão
              </Button>
            )
          )}
          {target.kind === "ids" ? (
            <MakeRecurring
              ids={target.ids}
              categoryId={shared.size === 1 ? (onlyCategory ?? null) : null}
              accounts={accounts}
              categories={categories}
              onDone={() => done("Recorrente criado em Recorrentes")}
            >
              {more}
            </MakeRecurring>
          ) : (
            more()
          )}
        </div>
      )}
    </div>
  );
}

/** Sentinel for "Sem categoria"/"Sem tag" in a phone picker (null outside). */
const NONE = "__none__";

function BarAction({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center gap-1 rounded-xl py-1.5 text-xs text-soft outline-none active:bg-muted focus-visible:bg-muted disabled:opacity-40"
    >
      <Icon className="size-5 text-foreground" aria-hidden />
      {label}
    </button>
  );
}
