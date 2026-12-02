"use client";

import { useTable, type RowSelectionState } from "@tanstack/react-table";
import { useEffect, useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SplitDialog } from "@/features/splits/components/split-dialog";
import { questionLabel, type ReviewQuestion, type ReviewQuestions } from "@/features/review/items";
import { formatBRL } from "@/lib/money";
import { bulkUpdateTransactions, markReviewed, markUnreviewed, type BulkChange, type BulkTarget } from "../actions";
import type { TransactionListItem } from "../queries";
import { MakeRecurring } from "./make-recurring";
import { columns, dayLabel, features, type CategoryOption, type TransactionTableRow } from "./transaction-columns";
import { TransactionPanel, type PanelOptions } from "./transaction-panel";
import { ColorDot } from "@/components/color-dot";

type Props = PanelOptions & {
  rows: TransactionListItem[];
  /** Matching transactions on every page. */
  total: number;
  /** Current filters as a query string, for "select all matching". */
  search: string;
  /** Listed in Revisão: the open questions by transaction; rows with one come first, in their own group. */
  questions?: ReviewQuestions;
  /** In Revisão: how many wait, beyond the rows listed here. */
  pendingTotal?: number;
};

const getRowId = (tx: TransactionListItem) => tx.id;

/**
 * The transactions grouped by day. A click opens the side panel with every decision about one
 * transaction; the checkboxes select several for the bar on top. Key it by filters and page: the
 * selection never outlives the rows it was made on.
 */
export function TransactionTable({ rows, total, search, questions, pendingTotal, ...options }: Props) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [allMatching, setAllMatching] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // The row as it was when opened: in "A revisar" it leaves the list once decided, the panel stays.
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

  /** The next row still to review after the open one (wrapping around), else closes. */
  function next() {
    const from = rows.findIndex((r) => r.id === openId);
    const ordered = [...rows.slice(from + 1), ...rows.slice(0, Math.max(0, from))];
    show(ordered.find((r) => (!r.reviewed || questions?.[r.id]) && r.id !== openId) ?? null);
  }

  const selectedIds = table.getSelectedRowIds();
  const pageSelected = table.getIsAllRowsSelected();
  function clear() {
    setAllMatching(false);
    setRowSelection({});
  }

  const all = table.getRowModel().rows;
  const groups: { title: string | null; rows: TransactionTableRow[] }[] = questions
    ? [
        { title: "Com pergunta", rows: all.filter((r) => questions[r.id]) },
        { title: "Para revisar", rows: all.filter((r) => !questions[r.id]) },
      ].filter((g) => g.rows.length > 0)
    : [{ title: null, rows: all }];

  return (
    <div className="space-y-2">
      <BulkBar
        count={allMatching ? total : selectedIds.length}
        target={allMatching ? { kind: "filters", search } : { kind: "ids", ids: selectedIds }}
        total={total}
        options={options}
        selectedRows={rows.filter((r) => rowSelection[r.id])}
        asked={questions ? rows.filter((r) => rowSelection[r.id] && questions[r.id]).length : 0}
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

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="card overflow-hidden p-0">
          <div className="flex items-center gap-3 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <Checkbox
              aria-label="Selecionar a página"
              checked={table.getIsAllRowsSelected() || (table.getIsSomeRowsSelected() && "indeterminate")}
              onCheckedChange={(value) => table.toggleAllRowsSelected(!!value)}
            />
            Selecionar a página · Shift+clique seleciona um intervalo
          </div>
          {groups.map((group) => (
            <div key={group.title ?? "all"}>
              {group.title && (
                <h3 className="flex justify-between border-b border-divider bg-sunken px-4 py-2 text-xs text-muted-foreground tabular-nums">
                  <span className="font-medium text-soft">{group.title}</span>
                  <span>{group.rows.length}</span>
                </h3>
              )}
              {[...byDay(group.rows)].map(([date, dayRows]) => (
                <section key={date} aria-label={dayLabel(date)}>
                  <h4 className="flex justify-between bg-sunken px-4 py-1.5 text-xs text-muted-foreground tabular-nums">
                    <span className="first-letter:uppercase">{dayLabel(date)}</span>
                    {!group.title && <span>{formatBRL(dayRows.reduce((sum, r) => (r.original.isTransfer ? sum : sum + r.original.amount), 0))}</span>}
                  </h4>
                  <ul className="divide-y divide-divider">
                    {dayRows.map((row) => (
                      <TransactionRow
                        key={row.id}
                        row={row}
                        categories={options.categories}
                        questions={questions?.[row.id]}
                        open={row.id === openId}
                        onOpen={() => show(row.id === openId ? null : row.original)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}
        </div>
        {/* Always beside the list from lg, with the empty state; on the phone it opens over the list with a row. */}
        <aside
          aria-label="Detalhe da transação"
          className={`card fixed inset-x-0 bottom-0 z-30 max-h-[85vh] overflow-y-auto rounded-b-none shadow-lg lg:sticky lg:top-4 lg:z-auto lg:max-h-[calc(100vh-2rem)] lg:rounded-b-xl lg:shadow-none ${open ? "" : "max-lg:hidden"}`}
        >
          {open ? (
            <TransactionPanel
              key={open.id}
              tx={open}
              options={options}
              questions={questions?.[open.id]}
              step={questions !== undefined ? { position: rows.findIndex((r) => r.id === open.id) + 1, total: pendingTotal ?? rows.length } : null}
              onClose={() => show(null)}
              onNext={next}
              onSplit={setSplitting}
            />
          ) : (
            <div className="grid min-h-80 place-items-center text-center">
              <div>
                <p className="font-medium">Selecione para ver detalhes</p>
                <p className="mt-1 text-[13px] text-muted-foreground">Clique numa transação para mudar a categoria, a tag, o recorrente, dividir ou responder as perguntas.</p>
              </div>
            </div>
          )}
        </aside>
      </div>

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
  questions,
  open,
  onOpen,
}: {
  row: TransactionTableRow;
  categories: CategoryOption[];
  questions: ReviewQuestion[] | undefined;
  open: boolean;
  onOpen: () => void;
}) {
  const tx = row.original;
  const category = categories.find((c) => c.id === tx.categoryId);
  const muted = tx.isTransfer || (tx.settles !== null && tx.settles.amount >= tx.amount);

  return (
    <li className={`flex items-center gap-3 px-4 hover:bg-brand-soft/50 ${open ? "bg-brand-soft" : row.getIsSelected() ? "bg-sunken" : ""}`}>
      <Checkbox
        aria-label={`Selecionar ${tx.description}`}
        checked={row.getIsSelected()}
        onClick={(e) => row.getToggleSelectedHandler()({ target: { checked: !row.getIsSelected() }, shiftKey: e.shiftKey })}
      />
      <button
        type="button"
        onClick={onOpen}
        aria-expanded={open}
        // Beside the panel (from lg) the account column gives way.
        className="grid min-w-0 flex-1 grid-cols-[0.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-2.5 text-left text-sm md:grid-cols-[0.5rem_minmax(0,1fr)_10rem_8rem_7rem] lg:grid-cols-[0.5rem_minmax(0,1fr)_9rem_7rem]"
      >
        <span aria-label={tx.reviewed ? undefined : "A revisar"} className={`size-2 rounded-full ${tx.reviewed ? "" : "bg-primary"}`} />
        <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          <span className="truncate">{tx.description}</span>
          {questions?.[0] && (
            <span className="shrink-0 rounded-full bg-brand-soft px-1.5 text-[11px] whitespace-nowrap text-primary">
              {questionLabel(questions[0])}
              {questions.length > 1 && ` +${questions.length - 1}`}
            </span>
          )}
          <Badges tx={tx} />
        </span>
        <span className="col-start-2 row-start-2 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:col-start-auto md:row-start-auto md:text-[13px] md:text-foreground">
          <ColorDot color={category?.color ?? null} className="size-2" />
          <span className="truncate">{tx.isTransfer ? transferLabel(tx) : (category?.name ?? "Sem categoria")}</span>
        </span>
        <span className="hidden min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:max-lg:flex">
          <ColorDot color={tx.accountColor} className="size-1.5" />
          <span className="truncate">{tx.accountName}</span>
        </span>
        <span
          className={`col-start-3 row-span-2 row-start-1 text-right tabular-nums md:col-start-auto md:row-span-1 md:row-start-auto ${
            muted ? "text-muted-foreground" : tx.amount > 0 ? "text-positive" : ""
          }`}
        >
          {formatBRL(tx.amount)}
        </span>
      </button>
    </li>
  );
}

function transferLabel(tx: TransactionListItem): string {
  if (tx.paysBill) return "pagamento de fatura";
  return tx.peerAccountName ? `transferência ${tx.amount < 0 ? "→" : "←"} ${tx.peerAccountName}` : "transferência";
}

const badge = "shrink-0 rounded-md bg-muted px-1.5 text-[11px] whitespace-nowrap text-soft";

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
          {tx.split.received >= tx.split.expected || tx.split.closed ? "dividida" : `a receber ${formatBRL(tx.split.expected - tx.split.received)}`}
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

/** Select value for "leave this field as it is". */
const KEEP = "keep";

function BulkBar({
  count,
  target,
  total,
  options,
  selectedRows,
  asked,
  onDone,
  onSplit,
}: {
  count: number;
  target: BulkTarget;
  total: number;
  options: PanelOptions;
  /** Selected rows on this page (empty in "all matching" mode). */
  selectedRows: TransactionListItem[];
  /** Selected rows with an open question: confirming them doesn't answer it. */
  asked: number;
  onDone: () => void;
  onSplit: (transactionId: string) => void;
}) {
  const { categories, projects, accounts } = options;
  const [categoryId, setCategoryId] = useState(KEEP);
  const [projectId, setProjectId] = useState(KEEP);
  // null until clicked: untouched, each transaction keeps its flag.
  const [isTransfer, setIsTransfer] = useState<boolean | null>(null);
  const allTransfers = selectedRows.length > 0 && selectedRows.every((r) => r.isTransfer);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  const change: BulkChange = {
    ...(categoryId !== KEEP ? { categoryId: categoryId || null } : {}),
    ...(projectId !== KEEP ? { projectId: projectId || null } : {}),
    ...(isTransfer !== null ? { isTransfer } : {}),
  };
  const hasChange = Object.keys(change).length > 0;
  const [single] = selectedRows;
  const splittable = selectedRows.length === 1 && single && single.amount < 0 && !single.isTransfer ? single : null;
  const unreviewed = selectedRows.filter((r) => !r.reviewed).map((r) => r.id);
  const reviewed = selectedRows.filter((r) => r.reviewed).map((r) => r.id);
  const shared = new Set(selectedRows.map((r) => r.categoryId));
  const [onlyCategory] = shared;

  function done(text: string) {
    setCategoryId(KEEP);
    setProjectId(KEEP);
    setIsTransfer(null);
    onDone();
    setMessage({ text, error: false });
  }

  async function save() {
    if (
      target.kind === "filters" &&
      !(await confirm({ title: `Aplicar a todas as ${total} transações do filtro?`, description: "Inclui as das outras páginas.", action: "Aplicar" }))
    )
      return;
    setMessage(null);
    startTransition(async () => {
      const result = await bulkUpdateTransactions(target, change);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      done(`${result.updated} ${result.updated === 1 ? "transação atualizada" : "transações atualizadas"}.`);
    });
  }

  function review() {
    setMessage(null);
    startTransition(async () => {
      const result = await markReviewed(unreviewed);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      done(`${result.confirmed} ${result.confirmed === 1 ? "revisada" : "revisadas"}.`);
    });
  }

  function reopen() {
    setMessage(null);
    startTransition(async () => {
      const result = await markUnreviewed(reviewed);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      done(`${result.reopened} ${result.reopened === 1 ? "voltou" : "voltaram"} para a Revisão.`);
    });
  }

  return (
    <>
      {count > 0 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-popover px-3 py-2 text-sm shadow-sm">
          <span className="font-medium">
            {count} {count === 1 ? "selecionada" : "selecionadas"}
          </span>
          <span className="flex items-center gap-1.5">
            <ColorDot color={categories.find((c) => c.id === categoryId)?.color ?? null} />
            <select aria-label="Categoria para as selecionadas" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} disabled={pending} className="input w-48 py-1">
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
            <ColorDot color={projects.find((p) => p.id === projectId)?.color ?? null} />
            <select aria-label="Tag para as selecionadas" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={pending} className="input w-40 py-1">
              <option value={KEEP}>Tag: manter</option>
              <option value="">Sem tag</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </span>
          <label className="flex items-center gap-1.5" title="Não contam nos totais. Só é aplicado se você mexer aqui; pagamentos de fatura não são alterados.">
            <Checkbox checked={isTransfer ?? allTransfers} onCheckedChange={(value) => setIsTransfer(value === true)} disabled={pending} />
            Transferência
          </label>
          <Button size="sm" onClick={save} disabled={pending || !hasChange}>
            Salvar
          </Button>
          {unreviewed.length > 0 && (
            <Button size="sm" variant="outline" onClick={review} disabled={pending}>
              Marcar como revisadas
            </Button>
          )}
          {reviewed.length > 0 && (
            <Button size="sm" variant="outline" onClick={reopen} disabled={pending}>
              Marcar como não revisadas
            </Button>
          )}
          {asked > 0 && (
            <span className="text-xs text-muted-foreground">
              {asked === 1 ? "1 tem pergunta aberta e continua na lista" : `${asked} têm pergunta aberta e continuam na lista`}
            </span>
          )}
          {target.kind === "ids" && (
            <MakeRecurring
              ids={target.ids}
              categoryId={categoryId !== KEEP ? categoryId || null : shared.size === 1 ? (onlyCategory ?? null) : null}
              accounts={accounts}
              categories={categories}
              onDone={() => done("Recorrente criado. Veja em Recorrentes.")}
            >
              {(props) => (
                <Button size="sm" variant="outline" title="Criar um recorrente (despesa ou entrada) a partir destas ocorrências" {...props}>
                  Tornar recorrente
                </Button>
              )}
            </MakeRecurring>
          )}
          {target.kind === "ids" && splittable && (
            <Button size="sm" variant="outline" onClick={() => onSplit(splittable.id)} disabled={pending} title="Rateio, reembolso ou estorno: conta só a sua parte">
              {splittable.split ? "Editar divisão" : "Dividir"}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onDone} disabled={pending} className="ml-auto">
            Limpar seleção
          </Button>
        </div>
      )}
      {message && <p className={`text-sm ${message.error ? "text-destructive" : "text-positive"}`}>{message.text}</p>}
    </>
  );
}
