"use client";

import { useTable, type RowSelectionState } from "@tanstack/react-table";
import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { PanelFrame } from "@/components/detail-panel";
import { Checkbox } from "@/components/ui/checkbox";
import { SplitDialog } from "@/features/splits/components/split-dialog";
import { markReviewed, setTransactionCategory } from "@/features/transactions/actions";
import { columns, dayLabel, features, type CategoryOption, type TransactionTableRow } from "@/features/transactions/components/transaction-columns";
import { TransactionPanel, type PanelOptions } from "@/features/transactions/components/transaction-panel";
import type { TransactionListItem } from "@/features/transactions/queries";
import { questionLabel, type ReviewQuestions } from "../items";
import { REVIEW_PAGE_SIZE, reviewPageHref } from "../review-page";
import { Money } from "@/features/privacy/components/money";
import { Button } from "@/components/ui/button";
import { OptionSelect } from "@/components/option-select";
import { ColorDot } from "@/components/color-dot";

type Props = {
  /** This page of A revisar: the ones with a question first. */
  rows: TransactionListItem[];
  questions: ReviewQuestions;
  options: PanelOptions;
  page: number;
  /** Everything A revisar lists, on every page. */
  total: number;
  /** Every unreviewed transaction, for "mark all": only what was listed when the page rendered. */
  pendingIds: string[];
};

const getRowId = (tx: TransactionListItem) => tx.id;

/**
 * Início's A revisar: a page of the transactions to review, the category changed inline, a click opens the
 * transaction panel over the cards with every other decision. The footer marks the selected as reviewed, or all
 * of them with nothing selected. Key it by page: the selection never outlives the rows it was made on.
 */
export function ReviewCard({ rows, questions, options, page, total, pendingIds }: Props) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [openId, setOpenId] = useState<string | null>(null);
  // The row as it was when opened: it leaves the list once decided, the panel stays.
  const [opened, setOpened] = useState<TransactionListItem | null>(null);
  const [splitting, setSplitting] = useState<string | null>(null);
  // Picked inline, until the refresh brings the row back (or takes it away).
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();
  const table = useTable({ features, columns, data: rows, getRowId, state: { rowSelection }, onRowSelectionChange: setRowSelection });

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

  /** The next row on this page still to review after the open one (wrapping around), else closes. */
  function next() {
    const from = rows.findIndex((r) => r.id === openId);
    const ordered = [...rows.slice(from + 1), ...rows.slice(0, Math.max(0, from))];
    show(ordered.find((r) => (!r.reviewed || questions[r.id]) && r.id !== openId) ?? null);
  }

  function changeCategory(tx: TransactionListItem, categoryId: string | null) {
    setError(null);
    setPicked((p) => ({ ...p, [tx.id]: categoryId }));
    startTransition(async () => {
      const result = await setTransactionCategory(tx.id, categoryId);
      if (!result.ok) setError(result.message);
    });
  }

  const selectedIds = table.getSelectedRowIds();
  const ids = selectedIds.length > 0 ? rows.filter((r) => rowSelection[r.id] && !r.reviewed).map((r) => r.id) : pendingIds;

  async function review() {
    if (
      selectedIds.length === 0 &&
      !(await confirm({
        title: `Marcar todas as ${ids.length} transações como revisadas?`,
        description: "Inclui as das outras páginas. As que têm pergunta continuam na lista até você responder.",
        action: "Marcar como revisadas",
      }))
    )
      return;
    setError(null);
    startTransition(async () => {
      const result = await markReviewed(ids);
      if (!result.ok) return setError(result.message);
      setRowSelection({});
    });
  }

  const first = (page - 1) * REVIEW_PAGE_SIZE + 1;
  const lastPage = Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE));

  return (
    <>
      <div>
        {[...byDay(table.getRowModel().rows)].map(([date, dayRows]) => (
          <section key={date} aria-label={dayLabel(date)}>
            <DayHeader date={date} total={dayRows.reduce((sum, r) => (r.original.kind === "transfer" ? sum : sum + r.original.amount), 0)} />
            <ul>
              {dayRows.map((row) => (
                <ReviewRow
                  key={row.id}
                  row={row}
                  categoryId={row.id in picked ? (picked[row.id] ?? null) : row.original.categoryId}
                  categories={options.categories}
                  question={firstQuestion(questions, row.id)}
                  open={row.id === openId}
                  disabled={pending}
                  onOpen={() => show(row.id === openId ? null : row.original)}
                  onCategory={(categoryId) => changeCategory(row.original, categoryId)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider px-5 py-3 text-[13px] lg:px-7">
        <nav aria-label="Páginas de A revisar" className="flex items-center gap-1.5 text-muted-foreground tabular-nums">
          <PageLink page={page - 1} disabled={page <= 1} label="Página anterior">
            ‹
          </PageLink>
          <span>
            {first}–{first + rows.length - 1} de {total}
          </span>
          <PageLink page={page + 1} disabled={page >= lastPage} label="Próxima página">
            ›
          </PageLink>
        </nav>
        <div className="flex items-center gap-2">
          {selectedIds.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setRowSelection({})} className="bg-card">
              Limpar seleção
            </Button>
          )}
          <Button size="sm" onClick={review} disabled={pending || ids.length === 0}>
            {selectedIds.length > 0 ? `Marcar ${ids.length} como ${ids.length === 1 ? "revisada" : "revisadas"}` : "Marcar todas como revisadas"}
          </Button>
        </div>
      </div>
      {error && <p className="px-5 py-2 text-sm text-destructive lg:px-7">{error}</p>}

      {open && (
        <PanelFrame open overlay label="Detalhe da transação">
          <TransactionPanel
            key={open.id}
            tx={open}
            options={options}
            questions={questions[open.id]}
            step={{ position: first + rows.findIndex((r) => r.id === open.id), total }}
            onClose={() => show(null)}
            onNext={next}
            onSplit={setSplitting}
          />
        </PanelFrame>
      )}
      <SplitDialog transactionId={splitting} onClose={() => setSplitting(null)} />
    </>
  );
}

/** The day's date and total, without a sign: green when more came in than went out. */
function DayHeader({ date, total }: { date: string; total: number }) {
  return (
    <h3 className="flex justify-between border-t border-divider bg-sunken px-5 py-2 text-xs text-muted-foreground tabular-nums lg:px-7">
      <span className="first-letter:uppercase">{dayLabel(date)}</span>
      <span className={total > 0 ? "text-positive" : ""}>
        <Money cents={Math.abs(total)} />
      </span>
    </h3>
  );
}

/** Rows by date, in list order (the ones with a question come first, so their days do too). */
function byDay(rows: TransactionTableRow[]): Map<string, TransactionTableRow[]> {
  const days = new Map<string, TransactionTableRow[]>();
  for (const row of rows) days.set(row.original.date, [...(days.get(row.original.date) ?? []), row]);
  return days;
}

function firstQuestion(questions: ReviewQuestions, id: string): string | null {
  const [question] = questions[id] ?? [];
  return question ? questionLabel(question) : null;
}

function PageLink({ page, disabled, label, children }: { page: number; disabled: boolean; label: string; children: ReactNode }) {
  const box = "grid size-7 place-items-center rounded-md border border-input bg-card text-foreground";
  if (disabled)
    return (
      <span aria-hidden className={`${box} opacity-40`}>
        {children}
      </span>
    );
  return (
    <Link href={reviewPageHref(page)} scroll={false} aria-label={label} className={`${box} hover:bg-sunken`}>
      {children}
    </Link>
  );
}

function ReviewRow({
  row,
  categoryId,
  categories,
  question,
  open,
  disabled,
  onOpen,
  onCategory,
}: {
  row: TransactionTableRow;
  categoryId: string | null;
  categories: CategoryOption[];
  /** The first open question, as a short label: the row only flags it, the panel asks it. */
  question: string | null;
  open: boolean;
  disabled: boolean;
  onOpen: () => void;
  onCategory: (categoryId: string | null) => void;
}) {
  const tx = row.original;
  const category = categoryId ? categories.find((c) => c.id === categoryId) : undefined;
  return (
    <li
      // Fixed columns: a long description never pushes the category or the amount.
      className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 border-t border-divider px-5 hover:bg-muted lg:px-7 sm:grid-cols-[auto_minmax(0,1fr)_12rem_7rem] ${open || row.getIsSelected() ? "bg-muted" : ""}`}>
      <Checkbox
        aria-label={`Selecionar ${tx.description}`}
        checked={row.getIsSelected()}
        onClick={(e) => row.getToggleSelectedHandler()({ target: { checked: !row.getIsSelected() }, shiftKey: e.shiftKey })}
      />
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-11 min-w-0 flex-col justify-center py-2.5 text-left text-sm">
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <span className="truncate">{tx.description}</span>
          {question && (
            <span
              title={`Pergunta: ${question}`}
              aria-label="Tem pergunta"
              className="grid size-4 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-primary ring-1 ring-primary/30"
            >
              ?
            </span>
          )}
        </span>
        {/* On the phone the category goes under the description. */}
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground sm:hidden">
          {tx.kind === "regular" ? (
            <>
              <ColorDot color={category?.color ?? null} className="size-[7px]" />
              <span className="truncate">{category?.name ?? "Sem categoria"}</span>
            </>
          ) : (
            kindLabel(tx)
          )}
        </span>
      </button>
      {tx.kind !== "regular" ? (
        <span className="truncate px-2.5 text-[13px] text-muted-foreground max-sm:hidden">{kindLabel(tx)}</span>
      ) : (
        <CategoryPicker value={categoryId} categories={categories} disabled={disabled} label={`Categoria de ${tx.description}`} onChange={onCategory} />
      )}
      <button
        type="button"
        tabIndex={-1}
        onClick={onOpen}
        className={`py-2.5 text-right text-sm whitespace-nowrap tabular-nums ${tx.kind === "transfer" ? "text-muted-foreground" : tx.amount > 0 ? "text-positive" : ""}`}
      >
        <Money cents={Math.abs(tx.amount)} />
      </button>
    </li>
  );
}

const kindLabel = (tx: TransactionListItem) => (tx.kind === "income" ? "renda" : tx.paysBill ? "pagamento de fatura" : "transferência");

/** The category as a quiet label that opens the picker. */
function CategoryPicker({
  value,
  categories,
  disabled,
  label,
  onChange,
}: {
  value: string | null;
  categories: CategoryOption[];
  disabled: boolean;
  label: string;
  onChange: (categoryId: string | null) => void;
}) {
  return (
    <OptionSelect
      aria-label={label}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      noneLabel="Sem categoria"
      colored
      searchable
      options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
      className="h-8 w-full gap-2 border-transparent bg-transparent px-2.5 text-[13px] text-soft shadow-none hover:border-input hover:bg-card data-[size=default]:h-8 max-sm:hidden dark:bg-transparent [&_svg]:size-3 [&_svg]:text-faint"
    />
  );
}
