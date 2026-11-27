"use client";

import { useTable, type ReactTable, type RowSelectionState } from "@tanstack/react-table";
import { useCallback, useEffect, useOptimistic, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createRecurring, draftRecurring } from "@/features/recurring/actions";
import { SplitDialog } from "@/features/debts/components/split-dialog";
import { RecurringForm } from "@/features/recurring/components/recurring-form";
import type { RecurringInput } from "@/features/recurring/schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleForm } from "@/features/rules/components/rule-form";
import {
  bulkUpdateTransactions,
  setTransactionCategory,
  type BulkChange,
  type BulkTarget,
  type RuleSuggestion,
} from "../actions";
import type { TransactionListItem } from "../queries";
import {
  CategoryDot,
  COLUMN_CLASS,
  columns,
  features,
  RowStateContext,
  type CategoryOption,
  type Features,
  type TransactionTableRow,
} from "./transaction-columns";

type Props = {
  rows: TransactionListItem[];
  categories: CategoryOption[];
  /** Active projects. */
  projects: CategoryOption[];
  accounts: { id: string; name: string }[];
  /** Matching transactions on every page. */
  total: number;
  /** Current filters as a query string, for "select all matching". */
  search: string;
};

const getRowId = (tx: TransactionListItem) => tx.id;

/** Key it by filters and page: the selection never outlives the rows it was made on. */
export function TransactionTable({ rows, categories, projects, accounts, total, search }: Props) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [allMatching, setAllMatching] = useState(false);
  // One rule suggestion at a time: categorizing another row replaces it.
  const [panel, setPanel] = useState<Panel>(null);
  const [splitting, setSplitting] = useState<string | null>(null);
  const panelOpen = panel !== null;
  useEffect(() => {
    if (!panelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanel(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panelOpen]);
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

  const selectedIds = table.getSelectedRowIds();
  const pageSelected = table.getIsAllRowsSelected();

  function clear() {
    setAllMatching(false);
    setRowSelection({});
  }

  return (
    <div className="space-y-2">
      <BulkBar
        count={allMatching ? total : selectedIds.length}
        target={allMatching ? { kind: "filters", search } : { kind: "ids", ids: selectedIds }}
        total={total}
        categories={categories}
        projects={projects}
        accounts={accounts}
        selectedRows={rows.filter((r) => rowSelection[r.id])}
        onDone={clear}
        onSplit={setSplitting}
      />

      {pageSelected && total > rows.length && (
        <p className="rounded-md bg-sunken px-3 py-2 text-sm">
          {allMatching ? (
            <>
              Todas as {total} transações do filtro estão selecionadas.{" "}
              <button type="button" onClick={clear} className="underline">
                Limpar seleção
              </button>
            </>
          ) : (
            <>
              As {rows.length} desta página estão selecionadas.{" "}
              <button type="button" onClick={() => setAllMatching(true)} className="underline">
                Selecionar todas as {total} do filtro
              </button>
            </>
          )}
        </p>
      )}

      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead key={header.id} className={COLUMN_CLASS[header.column.id]}>
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TransactionRow
              key={row.id}
              table={table}
              row={row}
              categories={categories}
              panel={panel?.rowId === row.id ? panel : null}
              onPanel={setPanel}
            />
          ))}
        </TableBody>
      </Table>

      <SplitDialog transactionId={splitting} onClose={() => setSplitting(null)} />
    </div>
  );
}

type Panel = (({ stage: "suggest"; suggestion: RuleSuggestion } | { stage: "apply" }) & { rowId: string }) | null;

function TransactionRow({
  table,
  row,
  categories,
  panel,
  onPanel,
}: {
  table: ReactTable<Features, TransactionListItem>;
  row: TransactionTableRow;
  categories: CategoryOption[];
  /** This row's panel, if it holds the open one. */
  panel: Panel;
  onPanel: (panel: Panel) => void;
}) {
  const tx = row.original;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Show the new value right away; the server refresh replaces it with the real one.
  const [categoryId, setOptimisticCategory] = useOptimistic(tx.categoryId);
  const showApply = useCallback(() => onPanel({ rowId: tx.id, stage: "apply" }), [onPanel, tx.id]);

  function changeCategory(nextCategoryId: string) {
    setError(null);
    startTransition(async () => {
      setOptimisticCategory(nextCategoryId || null);
      const result = await setTransactionCategory(tx.id, nextCategoryId || null);
      if (!result.ok) return setError(result.message);
      onPanel(result.suggestion ? { rowId: tx.id, stage: "suggest", suggestion: result.suggestion } : null);
    });
  }

  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";

  return (
    <RowStateContext
      value={{ categories, pending, categoryId, isTransfer: tx.isTransfer, error, changeCategory }}
    >
      <TableRow data-state={row.getIsSelected() ? "selected" : undefined} className={pending ? "opacity-60" : undefined}>
        {row.getAllCells().map((cell) => (
          <TableCell key={cell.id} className={`py-1.5 ${COLUMN_CLASS[cell.column.id] ?? ""}`}>
            <table.FlexRender cell={cell} />
          </TableCell>
        ))}
      </TableRow>

      {panel && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={row.getAllCells().length} className="bg-sunken px-3 py-3 whitespace-normal">
            {panel.stage === "suggest" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <p>
                    Criar regra para <strong>{categoryName(panel.suggestion.categoryId)}</strong>? Ajuste o padrão se
                    quiser.
                  </p>
                  <button type="button" onClick={() => onPanel(null)} className="btn-secondary">
                    Agora não
                  </button>
                </div>
                <RuleForm categories={categories} defaults={panel.suggestion} onDone={showApply} inline />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span>Regra criada.</span>
                <ApplyRulesButton />
                <button type="button" onClick={() => onPanel(null)} className="btn-secondary">
                  Fechar
                </button>
              </div>
            )}
          </TableCell>
        </TableRow>
      )}
    </RowStateContext>
  );
}

type BulkBarProps = {
  count: number;
  target: BulkTarget;
  total: number;
  categories: CategoryOption[];
  projects: CategoryOption[];
  accounts: { id: string; name: string }[];
  /** Selected rows on this page (empty in "all matching" mode). */
  selectedRows: TransactionListItem[];
  onDone: () => void;
  /** Opens the "Dividir" helper for one expense. */
  onSplit: (transactionId: string) => void;
};

/** Select value for "leave this field as it is". */
const KEEP = "keep";

function BulkBar({ count, target, total, categories, projects, accounts, selectedRows, onDone, onSplit }: BulkBarProps) {
  const [categoryId, setCategoryId] = useState(KEEP);
  const [projectId, setProjectId] = useState(KEEP);
  // null until clicked: untouched, each transaction keeps its flag.
  const [isTransfer, setIsTransfer] = useState<boolean | null>(null);
  // Starts checked when every selected row already is one.
  const allTransfers = selectedRows.length > 0 && selectedRows.every((r) => r.isTransfer);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<RecurringInput | null>(null);

  const change: BulkChange = {
    ...(categoryId !== KEEP ? { categoryId: categoryId || null } : {}),
    ...(projectId !== KEEP ? { projectId: projectId || null } : {}),
    ...(isTransfer !== null ? { isTransfer } : {}),
  };
  const hasChange = Object.keys(change).length > 0;
  // Dividir works on a single expense.
  const [single] = selectedRows;
  const splittable = selectedRows.length === 1 && single && single.amount < 0 && !single.isTransfer ? single : null;

  function makeRecurring() {
    if (target.kind !== "ids") return;
    setMessage(null);
    startTransition(async () => {
      const result = await draftRecurring(target.ids);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      // The category being set, else the selection's when they all share one.
      const shared = new Set(selectedRows.map((r) => r.categoryId));
      const [only] = shared;
      setDraft({
        ...result.draft,
        kind: "other",
        charges: result.draft.charges.map((c) => ({ ...c, id: null })),
        windowDays: 2,
        categoryId: categoryId !== KEEP ? categoryId || null : shared.size === 1 ? (only ?? null) : null,
      });
    });
  }

  function save() {
    if (target.kind === "filters" && !window.confirm(`Aplicar a todas as ${total} transações do filtro, em todas as páginas?`)) {
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await bulkUpdateTransactions(target, change);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      setCategoryId(KEEP);
      setProjectId(KEEP);
      setIsTransfer(null);
      onDone();
      setMessage({
        text: `${result.updated} ${result.updated === 1 ? "transação atualizada" : "transações atualizadas"}.`,
        error: false,
      });
    });
  }

  return (
    <>
      {count > 0 ? (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-md border border-input bg-popover px-3 py-2 text-sm shadow-sm">
          <span className="font-medium">
            {count} {count === 1 ? "selecionada" : "selecionadas"}
          </span>
          <span className="flex items-center gap-1.5">
            <CategoryDot color={categories.find((c) => c.id === categoryId)?.color ?? null} />
            <select
              aria-label="Categoria para as selecionadas"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={pending}
              className="input w-48 py-1"
            >
              <option value={KEEP}>Categoria: manter</option>
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </span>
          <span className="flex items-center gap-1.5">
            <CategoryDot color={projects.find((p) => p.id === projectId)?.color ?? null} />
            <select
              aria-label="Projeto para as selecionadas"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              disabled={pending}
              className="input w-40 py-1"
            >
              <option value={KEEP}>Projeto: manter</option>
              <option value="">Sem projeto</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </span>
          <label
            className="flex items-center gap-1.5"
            title="Não contam nos totais. Só é aplicado se você mexer aqui; pagamentos de fatura não são alterados."
          >
            <Checkbox
              checked={isTransfer ?? allTransfers}
              onCheckedChange={(value) => setIsTransfer(value === true)}
              disabled={pending}
            />
            Transferência
          </label>
          <Button size="sm" onClick={save} disabled={pending || !hasChange}>
            Salvar
          </Button>
          {target.kind === "ids" && (
            <Button
              size="sm"
              variant="outline"
              onClick={makeRecurring}
              disabled={pending}
              title="Criar um recorrente (despesa ou entrada) a partir destas ocorrências"
            >
              Tornar recorrente
            </Button>
          )}
          {target.kind === "ids" && splittable && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onSplit(splittable.id)}
              disabled={pending}
              title="Rateio ou reembolso: conta só a sua parte e o resto vai para A receber"
            >
              {splittable.split ? "Editar divisão" : "Dividir"}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onDone} disabled={pending} className="ml-auto">
            Limpar seleção
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Marque linhas para alterar várias de uma vez. Shift+clique seleciona um intervalo.</p>
      )}
      {message && <p className={`text-sm ${message.error ? "text-destructive" : "text-positive"}`}>{message.text}</p>}

      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Novo recorrente</DialogTitle>
            <DialogDescription>
              Preenchido a partir das {target.kind === "ids" ? target.ids.length : 0} transações selecionadas. As
              outras ocorrências do histórico são reconhecidas ao salvar.
            </DialogDescription>
          </DialogHeader>
          {draft && target.kind === "ids" && (
            <RecurringForm
              defaults={draft}
              accounts={accounts}
              categories={categories}
              submitLabel="Criar recorrente"
              onSubmit={(input) => createRecurring(input, target.ids)}
              onDone={() => {
                setDraft(null);
                onDone();
                setMessage({ text: "Recorrente criado. Veja em Recorrentes.", error: false });
              }}
              onCancel={() => setDraft(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
