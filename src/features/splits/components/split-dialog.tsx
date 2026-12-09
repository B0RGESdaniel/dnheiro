"use client";

import { useEffect, useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { DangerButton, FormFooter } from "@/components/form-footer";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate } from "@/lib/dates";
import { parseMoney, toReais } from "@/lib/money";
import { loadSplit, removeSplit, saveSplit, setSplitClosed, type SplitState } from "../actions";
import { defaultSettlement, expectedBack, splitKind } from "../split";
import { Money } from "@/features/privacy/components/money";

const KIND_LABELS = { chargeback: "estorno", reimbursement: "reembolso", split: "rateio" } as const;

/** The "Dividir" helper for one expense; `transactionId` null keeps it closed. */
export function SplitDialog({ transactionId, onClose }: { transactionId: string | null; onClose: () => void }) {
  return (
    <Dialog open={transactionId !== null} onOpenChange={(open) => !open && onClose()}>
      {/* One column no wider than the dialog: long descriptions truncate instead of widening it. */}
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-2xl">
        {/* Keyed so each expense starts from its own state. */}
        {transactionId && <SplitLoader key={transactionId} transactionId={transactionId} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function SplitLoader({ transactionId, onClose }: { transactionId: string; onClose: () => void }) {
  const [state, setState] = useState<SplitState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    loadSplit(transactionId).then((result) => {
      if (!current) return;
      if (result.ok) setState(result.state);
      else setError(result.message);
    });
    return () => {
      current = false;
    };
  }, [transactionId]);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Dividir despesa</DialogTitle>
        <DialogDescription>
          Rateio, reembolso ou estorno. A despesa fica na categoria dela, contando só a sua parte, e as entradas marcadas
          abatem o que falta receber sem contar como receita.
        </DialogDescription>
      </DialogHeader>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : state ? (
        <SplitForm state={state} onClose={onClose} />
      ) : (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      )}
    </>
  );
}

function SplitForm({ state, onClose }: { state: SplitState; onClose: () => void }) {
  const { expense, split, candidates } = state;
  const total = -expense.amount;
  const [people, setPeople] = useState(String(split?.people ?? 2));
  const [includesMe, setIncludesMe] = useState(split?.includesMe ?? true);
  // Follows people/includesMe until typed over.
  const [expectedText, setExpectedText] = useState<string | null>(split ? toReais(split.expectedBack) : null);
  // Checked inflows and how much each pays back, as typed ("12,50").
  const [allocations, setAllocations] = useState<ReadonlyMap<string, string>>(
    new Map((split?.settlements ?? []).map((p) => [p.id, toReais(p.amount)])),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const confirm = useConfirm();
  const needle = searchable(query.trim());
  // Checked ones stay visible while searching.
  const shown = needle
    ? candidates.filter((c) => allocations.has(c.id) || searchable(c.description).includes(needle))
    : candidates;

  const peopleCount = Number(people);
  const validPeople = Number.isInteger(peopleCount) && peopleCount >= 1 && peopleCount <= 50;
  const computed = validPeople ? expectedBack(total, peopleCount, includesMe) : 0;
  const expectedValue = expectedText ?? toReais(computed);
  const expectedCents = toCents(expectedValue);
  const amounts = [...allocations].map(([id, text]) => ({ id, amount: toCents(text) }));
  const received = amounts.reduce((sum, a) => sum + (a.amount ?? 0), 0);
  const sameCard = expense.onCard && amounts.some((a) => candidates.find((c) => c.id === a.id)?.accountId === expense.accountId);
  const overInflow = amounts.some((a) => a.amount !== null && a.amount > (candidates.find((c) => c.id === a.id)?.available ?? 0));
  const invalidAmount = amounts.some((a) => a.amount === null || a.amount <= 0) || overInflow;

  function toggle(id: string, inflow: number) {
    setAllocations((current) => {
      const next = new Map(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        // What is still owed, after the other inflows.
        const owed = (expectedCents ?? 0) - received;
        next.set(id, toReais(defaultSettlement(inflow, owed) || inflow));
      }
      return next;
    });
  }

  function setAllocation(id: string, text: string) {
    setAllocations((current) => new Map(current).set(id, text));
  }

  function setClosed(closed: boolean) {
    if (!split) return;
    startTransition(async () => {
      const result = await setSplitClosed(split.id, closed);
      if (!result.ok) return setError(result.message);
      onClose();
    });
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await saveSplit(expense.id, {
        people: validPeople ? peopleCount : null,
        includesMe,
        expectedBack: expectedValue,
        settlements: amounts.flatMap((a) => (a.amount ? [{ id: a.id, amount: a.amount }] : [])),
      });
      if (!result.ok) return setError(result.message);
      onClose();
    });
  }

  async function remove() {
    const confirmed = await confirm({
      title: `Desfazer a divisão de "${expense.description}"?`,
      description: "A despesa volta a contar inteira, e as entradas vinculadas voltam a contar como receita, sem categoria.",
      action: "Desfazer divisão",
      destructive: true,
    });
    if (!confirmed) return;
    startTransition(async () => {
      const result = await removeSplit(expense.id);
      if (!result.ok) return setError(result.message);
      onClose();
    });
  }

  return (
    <div className="space-y-4 text-sm">
      <p className="rounded-md bg-sunken px-3 py-2 tabular-nums">
        <span className="font-medium">{expense.description}</span> · {formatIsoDate(expense.date)} · <Money cents={total} />
      </p>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-soft">Dividido entre quantas pessoas?</span>
          <input
            type="number"
            min={1}
            max={50}
            value={people}
            onChange={(e) => setPeople(e.target.value)}
            disabled={pending}
            className="input w-24"
          />
        </label>
        <label className="flex items-center gap-2 pb-2">
          <Checkbox checked={includesMe} onCheckedChange={(v) => setIncludesMe(v === true)} disabled={pending} />
          Você está incluído
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-soft">A receber (R$)</span>
          <input
            inputMode="decimal"
            value={expectedValue}
            onChange={(e) => setExpectedText(e.target.value)}
            disabled={pending}
            className="input w-32 tabular-nums"
          />
        </label>
        {expectedText !== null && (
          <Button variant="link" onClick={() => setExpectedText(null)} className="pb-2 text-xs font-normal text-foreground underline" disabled={pending}>
            Recalcular (<Money cents={computed} />)
          </Button>
        )}
      </div>
      {expectedCents !== null && (
        <p className="text-soft tabular-nums">
          Sua parte: <span className="font-medium"><Money cents={Math.max(0, total - expectedCents)} /></span>
        </p>
      )}

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-medium">Entradas que abatem</h3>
          <span className="text-soft tabular-nums">
            recebido <Money cents={received} />
            {expectedCents !== null && <> de <Money cents={expectedCents} /></>}
            {received > 0 && ` · ${KIND_LABELS[splitKind({ received, total, sameCard })]}`}
          </span>
        </div>
        {overInflow && <p className="text-xs text-destructive">Uma entrada não pode abater mais do que tem livre.</p>}
        {candidates.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma entrada perto da data da despesa. Quando ela chegar, vincule aqui (a Revisão pergunta se o valor for o que falta).</p>
        ) : (
          <>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar pelo nome na descrição"
            aria-label="Buscar entradas"
            className="input"
          />
          {shown.length === 0 && <p className="text-muted-foreground">Nenhuma entrada com “{query.trim()}”.</p>}
          <ul className="max-h-72 divide-y divide-divider overflow-y-auto rounded-md border border-border">
            {shown.map((c) => (
              <li key={c.id} className="flex items-center gap-2 pr-3 hover:bg-sunken">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5 pl-3">
                  <Checkbox checked={allocations.has(c.id)} onCheckedChange={() => toggle(c.id, c.available)} disabled={pending} />
                  <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{formatIsoDate(c.date).slice(0, 5)}</span>
                  <span className="min-w-0 flex-1 truncate" title={c.description}>
                    {c.description}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    <AccountName name={c.accountName} color={c.accountColor} />
                  </span>
                  <span className="w-24 shrink-0 text-right text-positive tabular-nums">
                    <Money cents={c.amount} />
                    {c.available < c.amount && (
                      <span className="block text-xs text-muted-foreground" title="O resto já abate outras despesas divididas">
                        livre <Money cents={c.available} />
                      </span>
                    )}
                  </span>
                </label>
                {allocations.has(c.id) && (
                  <label className="flex shrink-0 items-center gap-1 text-xs text-soft" title="Quanto desta entrada abate a despesa; o resto conta como receita">
                    abate
                    <input
                      inputMode="decimal"
                      value={allocations.get(c.id)}
                      onChange={(e) => setAllocation(c.id, e.target.value)}
                      disabled={pending}
                      aria-label={`Quanto ${c.description} abate`}
                      className="input w-24 py-1 text-right tabular-nums"
                    />
                  </label>
                )}
              </li>
            ))}
          </ul>
          </>
        )}
      </div>

      {error && <p className="text-negative">{error}</p>}

      <FormFooter
        onCancel={onClose}
        danger={
          split && (
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <DangerButton onClick={remove} disabled={pending}>
                Desfazer divisão
              </DangerButton>
              {split.closed ? (
                <Button variant="outline" onClick={() => setClosed(false)} disabled={pending} title="Volta a esperar o que falta">
                  Reabrir
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => setClosed(true)}
                  disabled={pending}
                  title="Não vem mais nada: a sua parte passa a ser o total menos o que voltou. Salve antes se mudou algo."
                >
                  Encerrar com o que recebi
                </Button>
              )}
            </div>
          )
        }
      >
        <Button onClick={save} disabled={pending || expectedCents === null || invalidAmount}>
          Salvar
        </Button>
      </FormFooter>
    </div>
  );
}

/** Case- and accent-insensitive form for the search. */
function searchable(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** A typed money value ("1.234,50") in cents, or null when it isn't one. */
function toCents(text: string): number | null {
  try {
    return parseMoney(text, ",");
  } catch {
    return null;
  }
}
