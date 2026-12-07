"use client";

import { useTable, type RowSelectionState } from "@tanstack/react-table";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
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
      <div className="border-t border-border">
        {[...byDay(table.getRowModel().rows)].map(([date, dayRows]) => (
          <section key={date} aria-label={dayLabel(date)}>
            <h3 className="flex justify-between bg-sunken px-5 py-1.5 text-xs text-muted-foreground tabular-nums">
              <span className="first-letter:uppercase">{dayLabel(date)}</span>
              <span><Money cents={dayRows.reduce((sum, r) => (r.original.kind === "transfer" ? sum : sum + r.original.amount), 0)} /></span>
            </h3>
            <ul className="divide-y divide-divider">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-sunken px-5 py-2.5 text-[13px]">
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
            <button type="button" onClick={() => setRowSelection({})} className="btn-secondary bg-card px-2.5 py-1 text-[13px]">
              Limpar seleção
            </button>
          )}
          <button type="button" onClick={review} disabled={pending || ids.length === 0} className="btn-primary px-3 py-1 text-[13px]">
            {selectedIds.length > 0 ? `Marcar ${ids.length} como ${ids.length === 1 ? "revisada" : "revisadas"}` : "Marcar todas como revisadas"}
          </button>
        </div>
      </div>
      {error && <p className="px-5 py-2 text-sm text-destructive">{error}</p>}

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
  return (
    <li
      // Fixed columns: a long description never pushes the category or the amount.
      className={`grid grid-cols-[auto_minmax(0,1fr)_7rem] items-center gap-3 px-5 hover:bg-brand-soft/50 sm:grid-cols-[auto_minmax(0,1fr)_10rem_7rem] ${open ? "bg-brand-soft" : row.getIsSelected() ? "bg-sunken" : ""}`}>
      <Checkbox
        aria-label={`Selecionar ${tx.description}`}
        checked={row.getIsSelected()}
        onClick={(e) => row.getToggleSelectedHandler()({ target: { checked: !row.getIsSelected() }, shiftKey: e.shiftKey })}
      />
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-w-0 items-center gap-3 py-3.5 text-left text-sm">
        <span className="flex min-w-0 items-center gap-1.5">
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
      </button>
      {tx.kind !== "regular" ? (
        <span className="truncate px-2 text-[13px] text-muted-foreground max-sm:hidden">{tx.kind === "income" ? "renda" : tx.paysBill ? "pagamento de fatura" : "transferência"}</span>
      ) : (
        <CategoryPicker value={categoryId} categories={categories} disabled={disabled} label={`Categoria de ${tx.description}`} onChange={onCategory} />
      )}
      <button
        type="button"
        tabIndex={-1}
        onClick={onOpen}
        className={`py-3.5 text-right text-sm whitespace-nowrap tabular-nums ${tx.kind === "transfer" ? "text-muted-foreground" : tx.amount > 0 ? "text-positive" : ""}`}
      >
        <Money cents={tx.amount} />
      </button>
    </li>
  );
}

/** The category as a quiet label; a native select over it does the picking. */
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
  const category = categories.find((c) => c.id === value);
  return (
    <label className="relative flex min-w-0 items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-[13px] hover:border-input hover:bg-card has-focus-visible:border-ring max-sm:hidden">
      <ColorDot color={category?.color ?? null} className="size-2" />
      <span className={`truncate ${category ? "" : "text-muted-foreground"}`}>{category?.name ?? "Sem categoria"}</span>
      <ChevronDown className="ml-auto size-3 shrink-0 text-muted-foreground" aria-hidden />
      <select
        aria-label={label}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="">Sem categoria</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
