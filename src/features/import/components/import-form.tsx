"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { formatIsoDate } from "@/lib/dates";
import { runImport } from "../actions";
import { BANK_LABELS, KIND_LABELS, type ImportPreview, type ImportState } from "../state";
import { Money } from "@/features/privacy/components/money";
import { Button } from "@/components/ui/button";

type AccountOption = { id: string; name: string; type: "checking" | "credit" };

const idle: ImportState = { status: "idle" };

/** Cents → "1.234,56" for an editable text input. */
function centsToInput(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Changing the file or the destination invalidates the current preview. */
function isSourceField(target: EventTarget): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    ? target.name === "file" || target.name === "accountId"
    : false;
}

export function ImportForm({ accounts }: { accounts: AccountOption[] }) {
  const [state, dispatch, pending] = useActionState(runImport, idle);
  const [intent, setIntent] = useState<"preview" | "confirm">("preview");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [seenState, setSeenState] = useState(state);

  // React to each new action result: show a fresh preview, keep it through a failed
  // confirm (to fix the bill fields), drop it once imported.
  if (state !== seenState) {
    setSeenState(state);
    if (state.status === "preview") setPreview(state.preview);
    if (state.status === "done") setPreview(null);
  }

  // Submit manually: a plain <form action> is reset by React after each action,
  // which would clear the chosen file between preview and confirm.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const nextIntent = submitter?.getAttribute("value") === "confirm" ? "confirm" : "preview";
    const formData = new FormData(event.currentTarget);
    formData.set("intent", nextIntent);
    setIntent(nextIntent);
    startTransition(() => dispatch(formData));
  }

  const checking = accounts.filter((a) => a.type === "checking");
  const cards = accounts.filter((a) => a.type === "credit");

  return (
    <form onSubmit={handleSubmit} onChange={(e) => isSourceField(e.target) && setPreview(null)} className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-soft">Arquivo (CSV ou OFX)</span>
          <input name="file" type="file" accept=".csv,.ofx,text/csv" required className="input" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-soft">Destino</span>
          <select name="accountId" required defaultValue="" className="input">
            <option value="" disabled>
              Escolha…
            </option>
            <optgroup label="Contas">
              {checking.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Cartões">
              {cards.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <Button type="submit" variant="outline" name="intent" value="preview" disabled={pending}>
          {pending && intent === "preview" ? "Lendo…" : "Pré-visualizar"}
        </Button>
      </div>

      {state.status === "error" && !pending && (
        <p className="rounded-md bg-negative-soft px-3 py-2 text-sm text-negative">{state.message}</p>
      )}

      {state.status === "done" && !pending && (
        <div className="rounded-md bg-positive-soft px-3 py-2 text-sm text-positive">
          {state.inserted} {state.inserted === 1 ? "transação importada" : "transações importadas"}
          {state.skipped > 0 && `, ${state.skipped} já existiam`}
          {state.linkedToBill && " · fatura salva"}.{" "}
          <Link href="/transactions" className="underline">
            Ver transações
          </Link>
        </div>
      )}

      {preview && <PreviewPanel key={preview.fileName + preview.rows.length} preview={preview} />}

      {preview && (
        <div className="flex items-center gap-3">
          <Button
            type="submit"
            name="intent"
            value="confirm"
            disabled={pending || (preview.newCount === 0 && !preview.bill)}
          >
            {pending && intent === "confirm"
              ? "Importando…"
              : preview.newCount === 0
                ? "Salvar fatura"
                : `Importar ${preview.newCount} ${preview.newCount === 1 ? "nova" : "novas"}`}
          </Button>
          <span className="text-sm text-muted-foreground">O arquivo é lido de novo ao confirmar.</span>
        </div>
      )}
    </form>
  );
}

function PreviewPanel({ preview }: { preview: ImportPreview }) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">
          {KIND_LABELS[preview.kind]} {BANK_LABELS[preview.bank]} → {preview.accountName}
        </h2>
        <p className="text-sm text-soft">
          <strong>{preview.newCount}</strong> novas, <strong>{preview.existingCount}</strong> já existentes
          {preview.skippedByCutover > 0 && (
            <>
              , <strong>{preview.skippedByCutover}</strong> ignoradas (já vieram do Open Finance)
            </>
          )}
        </p>
      </div>

      {preview.bill && (
        <fieldset className="grid gap-3 rounded-md border border-border p-4 sm:grid-cols-3">
          <legend className="px-1 text-sm font-medium">Fatura</legend>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-soft">Fechamento</span>
            <input name="closeDate" type="date" required defaultValue={preview.bill.closeDate} className="input" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-soft">Vencimento</span>
            <input name="dueDate" type="date" required defaultValue={preview.bill.dueDate} className="input" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-soft">Total (R$)</span>
            <input
              name="totalAmount"
              inputMode="decimal"
              required
              defaultValue={centsToInput(preview.bill.totalAmount)}
              className="input"
            />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Total calculado pela soma das linhas, sem o pagamento da fatura anterior. Confira com o app do banco.
          </p>
        </fieldset>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">Data</th>
              <th className="py-2 pr-3 font-medium">Descrição</th>
              <th className="py-2 pr-3 font-medium">Parcela</th>
              <th className="py-2 pr-3 font-medium">Categoria</th>
              <th className="py-2 text-right font-medium">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-divider">
            {preview.rows.map((row) => (
              <tr key={row.key} className={row.exists ? "text-muted-foreground" : undefined}>
                <td className="py-1.5 pr-3 whitespace-nowrap">{formatIsoDate(row.date)}</td>
                <td className="py-1.5 pr-3">
                  {row.description}
                  {row.kind !== "regular" && (
                    <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-soft">{row.kind === "income" ? "renda" : "transferência"}</span>
                  )}
                  {row.exists && <span className="ml-2 text-xs">(já existe)</span>}
                </td>
                <td className="py-1.5 pr-3">{row.installment ?? ""}</td>
                <td className="py-1.5 pr-3">{row.categoryName ?? <span className="text-muted-foreground">Sem categoria</span>}</td>
                <td className={`py-1.5 text-right whitespace-nowrap tabular-nums ${row.amount < 0 ? "" : "text-positive"}`}>
                  <Money cents={row.amount} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
