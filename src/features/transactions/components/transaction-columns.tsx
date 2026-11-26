"use client";

import { createColumnHelper, rowSelectionFeature, tableFeatures, type Row } from "@tanstack/react-table";
import { createContext, use } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { AccountName } from "@/features/accounts/components/account-name";
import type { TransactionListItem } from "../queries";

export type CategoryOption = {
  id: string;
  /** "Alimentação › Mercado" for a subcategory. */
  name: string;
  color: string;
  /** The own name ("Mercado"), where the column is too narrow for the full label. */
  shortName?: string;
};

export const features = tableFeatures({ rowSelectionFeature });
export type Features = typeof features;
export type TransactionTableRow = Row<Features, TransactionListItem>;

/** Per-row editing state, owned by the row component and read by its cells. */
export type RowState = {
  categories: CategoryOption[];
  pending: boolean;
  categoryId: string | null;
  isTransfer: boolean;
  error: string | null;
  changeCategory: (categoryId: string) => void;
};

export const RowStateContext = createContext<RowState | null>(null);

function useRowState(): RowState {
  const state = use(RowStateContext);
  if (!state) throw new Error("RowStateContext missing");
  return state;
}

/**
 * TanStack's range selection reads `event.target.checked` and `shiftKey`; the shadcn
 * Checkbox is a button, so the click is translated into that shape.
 */
function SelectCell({ row }: { row: TransactionTableRow }) {
  return (
    <Checkbox
      aria-label={`Selecionar ${row.original.description}`}
      checked={row.getIsSelected()}
      onClick={(e) => row.getToggleSelectedHandler()({ target: { checked: !row.getIsSelected() }, shiftKey: e.shiftKey })}
    />
  );
}

function DescriptionCell({ tx }: { tx: TransactionListItem }) {
  const { isTransfer, error } = useRowState();
  return (
    <>
      {tx.description}
      {tx.installment && <span className="ml-2 text-xs text-zinc-500">{tx.installment}</span>}
      {tx.isPending && (
        <span
          className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800"
          title="Ainda não confirmada pelo banco: pode mudar até a fatura fechar"
        >
          pendente
        </span>
      )}
      {tx.project && (
        <span className="ml-2 inline-flex items-center gap-1 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-700" title="Projeto">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: tx.project.color }} />
          {tx.project.name}
        </span>
      )}
      {tx.recurringName && (
        <span className="ml-2 rounded bg-sky-50 px-1.5 py-0.5 text-xs text-sky-800" title="Ocorrência de um recorrente">
          recorrente · {tx.recurringName}
        </span>
      )}
      {tx.split && (
        <span
          className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-800"
          title="Dividida: conta só a sua parte; o resto está em A receber"
        >
          {tx.split.received >= tx.split.expected || tx.split.closed
            ? `${tx.split.received >= -tx.amount ? "reembolso" : "rateio"} · ${tx.split.closed ? "encerrado" : "recebido"}`
            : `a receber ${formatBRL(tx.split.expected - tx.split.received)}`}
        </span>
      )}
      {tx.settles && (
        <span
          className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600"
          title="Abate uma despesa dividida: essa parte não conta como receita"
        >
          acerto{tx.settles.amount < tx.amount ? ` ${formatBRL(tx.settles.amount)}` : ""} · {tx.settles.name}
        </span>
      )}
      {isTransfer && (
        <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
          {tx.paysBill
            ? "pagamento de fatura"
            : tx.peerAccountName
              ? `transferência ${tx.amount < 0 ? "→" : "←"} ${tx.peerAccountName}`
              : "transferência"}
        </span>
      )}
      {error && <span className="ml-2 text-xs text-red-600">{error}</span>}
    </>
  );
}

/** The category's color as a dot beside its name (as in the month's bars); hollow when uncategorized. */
export function CategoryDot({ color }: { color: string | null }) {
  return (
    <span
      aria-hidden
      className={`size-2.5 shrink-0 rounded-full ${color ? "" : "border border-zinc-400"}`}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}

function CategoryCell() {
  const { categories, categoryId, pending, changeCategory } = useRowState();
  const color = categories.find((c) => c.id === categoryId)?.color ?? null;
  return (
    <span className="flex items-center gap-1.5">
      <CategoryDot color={color} />
      <select
        aria-label="Categoria"
        value={categoryId ?? ""}
        onChange={(e) => changeCategory(e.target.value)}
        disabled={pending}
        className="w-full min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 hover:border-zinc-300"
      >
        <option value="">Sem categoria</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id} title={c.name}>
            {c.shortName ?? c.name}
          </option>
        ))}
      </select>
    </span>
  );
}

function AmountCell({ tx }: { tx: TransactionListItem }) {
  const { isTransfer } = useRowState();
  return (
    <span
      className={isTransfer || (tx.settles && tx.settles.amount >= tx.amount) ? "text-zinc-400" : tx.amount > 0 ? "text-green-700" : ""}
      title={
        tx.split
          ? `Sua parte: ${formatBRL(Math.min(0, tx.amount + (tx.split.closed ? Math.min(tx.split.received, tx.split.expected) : tx.split.expected)))}`
          : tx.settles && tx.settles.amount < tx.amount
            ? `Conta como receita: ${formatBRL(tx.amount - tx.settles.amount)}`
            : undefined
      }
    >
      {formatBRL(tx.amount)}
    </span>
  );
}

const helper = createColumnHelper<Features, TransactionListItem>();

/** Cell classes per column id, shared by header and body cells. */
export const COLUMN_CLASS: Record<string, string> = {
  select: "w-8",
  date: "whitespace-nowrap",
  account: "whitespace-nowrap text-zinc-500",
  category: "w-48",
  amount: "text-right whitespace-nowrap tabular-nums",
};

export const columns = helper.columns([
  helper.display({
    id: "select",
    header: ({ table }) => (
      <Checkbox
        aria-label="Selecionar a página"
        checked={table.getIsAllRowsSelected() || (table.getIsSomeRowsSelected() && "indeterminate")}
        onCheckedChange={(value) => table.toggleAllRowsSelected(!!value)}
      />
    ),
    cell: ({ row }) => <SelectCell row={row} />,
  }),
  helper.accessor("date", { header: "Data", cell: ({ getValue }) => formatIsoDate(getValue()) }),
  helper.accessor("description", { header: "Descrição", cell: ({ row }) => <DescriptionCell tx={row.original} /> }),
  helper.accessor("accountName", {
    id: "account",
    header: "Conta",
    cell: ({ row }) => <AccountName name={row.original.accountName} color={row.original.accountColor} />,
  }),
  helper.accessor("categoryId", { id: "category", header: "Categoria", cell: () => <CategoryCell /> }),
  helper.accessor("amount", { header: "Valor", cell: ({ row }) => <AmountCell tx={row.original} /> }),
]);
