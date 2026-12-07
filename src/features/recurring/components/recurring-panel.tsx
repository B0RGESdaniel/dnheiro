"use client";

import { usePrivacy } from "@/features/privacy/use-privacy";
import { maskMoney } from "@/features/privacy/privacy";
import { useState, useTransition, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { OptionSelect } from "@/components/option-select";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate, formatShortDate, formatYearMonth } from "@/lib/dates";
import { formatBRL, parseMoney, toReais } from "@/lib/money";
import {
  deleteRecurring,
  endBeforePeriod,
  linkOccurrence,
  setRecurringEnded,
  skipPeriod,
  unlinkOccurrence,
  updateRecurring,
} from "../actions";
import type { TimelinePoint } from "../overview";
import type { OccurrenceCandidate, RecurringListItem } from "../queries";
import { MAX_CHARGES, type RecurringInput } from "../schema";
import { Money } from "@/features/privacy/components/money";

type Option = { id: string; name: string; color?: string };

export type PanelLate = {
  period: string;
  expected: string;
  amount: number;
  charges: { id: string; expectedAmount: number }[];
  candidates: OccurrenceCandidate[];
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "novembro" for a month, "2026" for a year. */
const periodName = (period: string) => (period.length === 4 ? period : formatYearMonth(period).split(" ")[0]!);

/** "nov" or "nov/27" (the year only when it isn't the current one), "2026" for a year. */
function periodShort(period: string, currentYear: string): string {
  if (period.length === 4) return period;
  const month = MONTHS[Number(period.slice(5, 7)) - 1]!;
  return period.startsWith(currentYear) ? month : `${month}/${period.slice(2, 4)}`;
}

/** The item as the actions take it, charges included. */
function toInput(item: RecurringListItem): RecurringInput {
  return {
    name: item.name,
    accountId: item.accountId,
    charges: item.charges.map(({ id, matchType, pattern, expectedAmount, tolerancePct }) => ({ id, matchType, pattern, expectedAmount, tolerancePct })),
    cadence: item.cadence,
    day: item.day,
    month: item.month,
    windowDays: item.windowDays,
    categoryId: item.categoryId,
    startDate: item.startDate,
  };
}

/** A typed money value ("1.234,50") in cents, or null when it isn't one. */
function toCents(text: string): number | null {
  try {
    const cents = Math.abs(parseMoney(text, ","));
    return cents > 0 ? cents : null;
  } catch {
    return null;
  }
}

type Result = { ok: true } | { ok: false; message?: string; fieldErrors?: Partial<Record<string, string>> };

function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<Result>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) return onDone?.();
      // Form actions answer per field; the chips show the first one.
      const fieldError = result.fieldErrors ? Object.values(result.fieldErrors).find(Boolean) : undefined;
      setError(result.message ?? fieldError ?? "Não foi possível salvar");
    });
  }
  return { pending, error, run };
}

/** The panel bar's actions: ending (or reactivating) and deleting the item. */
export function RecurringActions({ item }: { item: Pick<RecurringListItem, "id" | "name" | "endedAt"> }) {
  const { pending, error, run } = useAction();
  const confirm = useConfirm();
  return (
    <>
      {error && <span className="truncate text-xs text-destructive">{error}</span>}
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        title={item.endedAt ? undefined : "Assinatura cancelada: deixa de ser esperada a partir de hoje"}
        onClick={() => run(() => setRecurringEnded(item.id, !item.endedAt))}
      >
        {item.endedAt ? "Reativar" : "Encerrar"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={async () => {
          const confirmed = await confirm({
            title: `Excluir "${item.name}"?`,
            description: "As transações continuam, só deixam de ser ocorrências.",
            action: "Excluir",
            destructive: true,
          });
          if (confirmed) run(() => deleteRecurring(item.id));
        }}
        className="font-normal text-negative hover:text-negative"
      >
        Excluir
      </Button>
    </>
  );
}

/** The recurring item's panel: what is late, the criteria as editable chips, timeline, totals per year and occurrences. */
export function RecurringPanel({
  item,
  status,
  late,
  timeline,
  years,
  accounts,
  categories,
  currentYear,
}: {
  item: RecurringListItem;
  status: ReactNode;
  late: PanelLate[];
  timeline: TimelinePoint[];
  years: { year: string; amount: number; periods: number }[];
  accounts: Option[];
  categories: Option[];
  currentYear: string;
}) {
  const { pending, error, run } = useAction();
  const confirm = useConfirm();
  const hidden = usePrivacy();
  const chargeAmount = new Map(item.charges.map((c) => [c.id, c.expectedAmount]));

  return (
    <div className={`text-sm ${pending ? "opacity-60" : ""}`}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <ColorDot color={item.categoryColor} />
        <span className="truncate">{item.name}</span>
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {item.cadence === "monthly" ? "mensal" : "anual"} · desde {periodShort(item.startDate.slice(0, item.cadence === "monthly" ? 7 : 4), "")}
        {status && <> · {status}</>}
      </p>
      <p className="mt-3 text-2xl font-medium tracking-tight tabular-nums">
        <Money cents={item.expectedAmount} />
        <span className="ml-1 text-sm font-normal text-muted-foreground">/{item.cadence === "monthly" ? "mês" : "ano"}</span>
      </p>

      {late.map((entry) => (
        <LateBlock key={entry.period} item={item} entry={entry} />
      ))}

      <Section title="Critérios" note="clique para editar">
        <Criteria item={item} accounts={accounts} categories={categories} />
      </Section>

      {timeline.length > 0 && (
        <Section title="Linha do tempo">
          <Timeline points={timeline} currentYear={currentYear} />
        </Section>
      )}

      <Section title="Total por ano">
        {years.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma ocorrência ainda.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {years.map((y) => (
              <div key={y.year} className="rounded-lg border border-divider bg-sunken px-3 py-2">
                <p className="text-xs text-muted-foreground">{y.year}</p>
                <p className="font-medium tabular-nums"><Money cents={y.amount} /></p>
                <p className="text-xs text-muted-foreground">
                  {y.periods} {item.cadence === "yearly" ? "vez" : y.periods === 1 ? "mês" : "meses"}
                </p>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Transações vinculadas">
        {item.occurrences.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma ocorrência reconhecida ainda.</p>
        ) : (
          <ul className="divide-y divide-divider">
            {item.occurrences.map((o) => {
              const expected = o.chargeId ? chargeAmount.get(o.chargeId) : undefined;
              const differs = expected !== undefined && Math.abs(o.amount) !== expected;
              return (
                <li key={o.id} className="flex items-center gap-2 py-1.5 text-[13px]">
                  <span className="w-11 shrink-0 text-muted-foreground tabular-nums">{formatShortDate(o.date)}</span>
                  <span className="min-w-0 flex-1 truncate" title={o.description}>
                    {o.description}
                  </span>
                  <span
                    className={`shrink-0 tabular-nums ${differs ? "text-warning" : ""}`}
                    title={differs ? `Diferente do valor esperado (${hidden ? maskMoney(expected, "brl") : formatBRL(expected)})` : undefined}
                  >
                    <Money cents={o.amount} />
                  </span>
                  <Button
                    variant="link"
                    className="text-xs font-normal text-muted-foreground hover:text-foreground"
                    disabled={pending}
                    title="Não é deste recorrente (não será reconhecida de novo)"
                    onClick={async () => {
                      const confirmed = await confirm({
                        title: `Desvincular de "${item.name}"?`,
                        description: `${o.description}, de ${formatIsoDate(o.date)}, deixa de ser ocorrência e não volta a ser reconhecida como "${item.name}".`,
                        action: "Desvincular",
                        destructive: true,
                      });
                      if (confirmed) run(() => unlinkOccurrence(o.id));
                    }}
                  >
                    desvincular
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {error && <p className="mt-2 text-destructive">{error}</p>}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-4 border-t border-divider pt-4">
      <h3 className="mb-2 flex items-baseline justify-between gap-2 text-[13px] font-medium text-soft">
        {title}
        {note && <span className="text-xs font-normal text-muted-foreground">{note}</span>}
      </h3>
      {children}
    </section>
  );
}

/** A period that came and went with nothing: pick the transaction, skip it, or end the item. */
function LateBlock({ item, entry }: { item: RecurringListItem; entry: PanelLate }) {
  const { pending, error, run } = useAction();
  const [picking, setPicking] = useState(false);
  const confirm = useConfirm();
  const name = periodName(entry.period);
  // The missing charge closest in amount.
  const chargeFor = (amount: number) =>
    entry.charges.reduce((best, c) => (Math.abs(Math.abs(amount) - c.expectedAmount) < Math.abs(Math.abs(amount) - best.expectedAmount) ? c : best));

  return (
    <div className={`mt-3 space-y-2 rounded-lg border border-negative/30 bg-negative-soft/60 p-3 ${pending ? "opacity-60" : ""}`}>
      <p>
        Não apareceu em {name} <span className="text-muted-foreground tabular-nums">(esperado {formatShortDate(entry.expected)}, <Money cents={entry.amount} />)</span>.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={pending} onClick={() => setPicking((p) => !p)}>
          Escolher a transação
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => skipPeriod(item.id, entry.period))}>
          Não teve em {name}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={async () => {
            const confirmed = await confirm({
              title: `Encerrar "${item.name}"?`,
              description: `Deixa de ser esperada a partir de ${name}.`,
              action: "Encerrar",
            });
            if (confirmed) run(() => endBeforePeriod(item.id, entry.period));
          }}
        >
          Foi cancelada
        </Button>
      </div>
      {picking &&
        (entry.candidates.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma saída sem vínculo perto dessa data.</p>
        ) : (
          <ul className="max-h-72 divide-y divide-divider overflow-y-auto">
            {entry.candidates.map((tx) => (
              <li key={tx.id} className="flex items-center gap-2 py-1.5 text-xs">
                <span className="min-w-0 flex-1">
                  <span className="block truncate" title={tx.description}>
                    {tx.description}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatShortDate(tx.date)} · <AccountName name={tx.accountName} color={tx.accountColor} />
                  </span>
                </span>
                <span className="tabular-nums"><Money cents={tx.amount} /></span>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => linkOccurrence(tx.id, chargeFor(tx.amount).id, entry.period))}>
                  É esta
                </Button>
              </li>
            ))}
          </ul>
        ))}
      {error && <p className="text-destructive">{error}</p>}
    </div>
  );
}

const DOT: Record<TimelinePoint["state"], string> = {
  paid: "border-positive bg-positive",
  late: "border-negative bg-negative",
  skipped: "border-faint bg-[repeating-linear-gradient(45deg,var(--card)_0_2px,var(--faint)_2px_3px)]",
  open: "border-border bg-card",
  current: "border-warning border-2 bg-card",
  future: "border-border bg-card",
};

const STATE_LABEL: Record<TimelinePoint["state"], string> = {
  paid: "pago",
  late: "não apareceu",
  skipped: "não teve",
  open: "sem ocorrência",
  current: "atual",
  future: "a vir",
};

function Timeline({ points, currentYear }: { points: TimelinePoint[]; currentYear: string }) {
  return (
    <>
      <ol className="flex overflow-x-auto pb-1">
        {points.map((p, i) => (
          <li
            key={p.period}
            title={`${periodName(p.period)}: ${STATE_LABEL[p.state]}`}
            className={`relative grid min-w-9 justify-items-center gap-1 text-[11px] ${p.state === "current" ? "font-semibold text-foreground" : "text-muted-foreground"}`}
          >
            {i > 0 && <span aria-hidden className="absolute top-1.5 right-1/2 left-[-50%] h-px bg-border" />}
            <span aria-hidden className={`relative z-[1] size-3 rounded-full border ${DOT[p.state]}`} />
            {periodShort(p.period, currentYear)}
            <span className="sr-only">{STATE_LABEL[p.state]}</span>
          </li>
        ))}
      </ol>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {(["paid", "late", "skipped", "future"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1">
            <span aria-hidden className={`size-2.5 rounded-full border ${DOT[s]}`} />
            {STATE_LABEL[s]}
          </span>
        ))}
      </p>
    </>
  );
}

type Editing =
  | { kind: "pattern" | "amount"; index: number }
  | { kind: "newCharge" | "day" | "cadence" | "account" | "category" | "start" | "name" };

function Chip({ active, onClick, children, dashed = false }: { active: boolean; onClick: () => void; children: ReactNode; dashed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12.5px] hover:border-primary ${
        active ? "border-primary bg-brand-soft" : dashed ? "border-dashed border-border text-muted-foreground" : "border-border bg-card"
      }`}
    >
      {children}
    </button>
  );
}

const Key = ({ children }: { children: ReactNode }) => <span className="text-muted-foreground">{children}</span>;

/** The matching criteria as chips; each opens its own small editor below them and saves the whole item. */
function Criteria({ item, accounts, categories }: { item: RecurringListItem; accounts: Option[]; categories: Option[] }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const is = (e: Editing) => editing?.kind === e.kind && ("index" in e ? editing !== null && "index" in editing && editing.index === e.index : true);
  const toggle = (e: Editing) => setEditing(is(e) ? null : e);
  const account = accounts.find((a) => a.id === item.accountId);
  const category = categories.find((c) => c.id === item.categoryId);
  const when =
    item.cadence === "monthly" ? `dia ${item.day}` : `${item.day} ${MONTHS[(item.month ?? 1) - 1]}`;

  return (
    <div className="space-y-2">
      {item.charges.map((c, index) => (
        <div key={c.id} className="space-y-1.5 rounded-lg border border-divider bg-sunken p-2">
          {item.charges.length > 1 && <p className="text-[11px] text-muted-foreground">Cobrança {index + 1}</p>}
          <div className="flex flex-wrap gap-1.5">
            <Chip active={is({ kind: "pattern", index })} onClick={() => toggle({ kind: "pattern", index })}>
              <Key>{c.matchType === "regex" ? "regex" : "contém"}</Key>
              <code className="truncate font-mono text-[11.5px]">{c.pattern}</code>
            </Chip>
            <Chip active={is({ kind: "amount", index })} onClick={() => toggle({ kind: "amount", index })}>
              <span className="tabular-nums"><Money cents={c.expectedAmount} /></span>
              <Key>{c.tolerancePct > 0 ? `± ${c.tolerancePct}%` : "exato"}</Key>
            </Chip>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5">
        <Chip active={is({ kind: "day" })} onClick={() => toggle({ kind: "day" })}>
          {when} <Key>± {item.windowDays} {item.windowDays === 1 ? "dia" : "dias"}</Key>
        </Chip>
        <Chip active={is({ kind: "cadence" })} onClick={() => toggle({ kind: "cadence" })}>
          {item.cadence === "monthly" ? "mensal" : "anual"}
        </Chip>
        <Chip active={is({ kind: "account" })} onClick={() => toggle({ kind: "account" })}>
          <Key>conta</Key> {account?.name ?? "qualquer"}
        </Chip>
        <Chip active={is({ kind: "category" })} onClick={() => toggle({ kind: "category" })}>
          {category ? (
            <>
              <ColorDot color={category.color} className="size-2" /> {category.name}
            </>
          ) : (
            <Key>sem categoria</Key>
          )}
        </Chip>
        <Chip active={is({ kind: "start" })} onClick={() => toggle({ kind: "start" })}>
          <Key>desde</Key> {formatIsoDate(item.startDate)}
        </Chip>
        <Chip active={is({ kind: "name" })} onClick={() => toggle({ kind: "name" })}>
          <Key>nome</Key> {item.name}
        </Chip>
        {item.charges.length < MAX_CHARGES && (
          <Chip dashed active={is({ kind: "newCharge" })} onClick={() => toggle({ kind: "newCharge" })}>
            + cobrança
          </Chip>
        )}
      </div>
      {editing && (
        <CriteriaEditor
          key={JSON.stringify(editing)}
          item={item}
          editing={editing}
          accounts={accounts}
          categories={categories}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

const field = "input w-full py-1.5";

/** One chip's editor: its fields as text, saved into the whole item. */
function CriteriaEditor({
  item,
  editing,
  accounts,
  categories,
  onClose,
}: {
  item: RecurringListItem;
  editing: Editing;
  accounts: Option[];
  categories: Option[];
  onClose: () => void;
}) {
  const { pending, error, run } = useAction();
  const confirm = useConfirm();
  const index = "index" in editing ? editing.index : 0;
  const charge = item.charges[index];
  const [text, setText] = useState(() => ({
    matchType: editing.kind === "newCharge" ? "contains" : (charge?.matchType ?? "contains"),
    pattern: editing.kind === "newCharge" ? (item.charges[0]?.pattern ?? "") : (charge?.pattern ?? ""),
    amount: editing.kind === "newCharge" ? "" : toReais(charge?.expectedAmount ?? 0),
    tolerance: editing.kind === "newCharge" ? "0" : String(charge?.tolerancePct ?? 0),
    day: String(item.day),
    windowDays: String(item.windowDays),
    cadence: item.cadence as string,
    month: String(item.month ?? Number(item.startDate.slice(5, 7))),
    accountId: item.accountId ?? "",
    categoryId: item.categoryId ?? "",
    startDate: item.startDate,
    name: item.name,
  }));
  const set = (key: keyof typeof text) => (e: { target: { value: string } }) => setText((t) => ({ ...t, [key]: e.target.value }));
  // A select's null ("Nenhuma", "Qualquer conta") is "" in the text state.
  const pick = (key: keyof typeof text) => (value: string | null) => setText((t) => ({ ...t, [key]: value ?? "" }));

  function save() {
    const input = toInput(item);
    const charges = [...input.charges];
    if (editing.kind === "pattern") charges[index] = { ...charges[index]!, matchType: text.matchType === "regex" ? "regex" : "contains", pattern: text.pattern };
    if (editing.kind === "amount" || editing.kind === "newCharge") {
      const cents = toCents(text.amount);
      if (cents === null) return run(async () => ({ ok: false, message: "Valor inválido" }));
      const values = { expectedAmount: cents, tolerancePct: Number(text.tolerance) };
      if (editing.kind === "amount") charges[index] = { ...charges[index]!, ...values };
      else charges.push({ id: null, matchType: text.matchType === "regex" ? "regex" : "contains", pattern: text.pattern, ...values });
    }
    const next: RecurringInput = {
      ...input,
      charges,
      ...(editing.kind === "day" && { day: Number(text.day), windowDays: Number(text.windowDays) }),
      ...(editing.kind === "cadence" && { cadence: text.cadence === "yearly" ? "yearly" : "monthly", month: text.cadence === "yearly" ? Number(text.month) : null }),
      ...(editing.kind === "account" && { accountId: text.accountId || null }),
      ...(editing.kind === "category" && { categoryId: text.categoryId || null }),
      ...(editing.kind === "start" && { startDate: text.startDate }),
      ...(editing.kind === "name" && { name: text.name }),
    };
    run(() => updateRecurring(item.id, next), onClose);
  }

  async function removeCharge() {
    const confirmed = await confirm({
      title: "Remover esta cobrança?",
      description: "As transações vinculadas a ela deixam de ser ocorrências.",
      action: "Remover",
      destructive: true,
    });
    if (!confirmed) return;
    const input = toInput(item);
    run(() => updateRecurring(item.id, { ...input, charges: input.charges.filter((_, i) => i !== index) }), onClose);
  }

  return (
    <div className={`space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm ${pending ? "opacity-60" : ""}`}>
      {(editing.kind === "pattern" || editing.kind === "newCharge") && (
        <label className="block space-y-1">
          <span className="font-medium">{editing.kind === "newCharge" ? "Nova cobrança" : "Padrão da descrição"}</span>
          <span className="flex gap-2">
            <OptionSelect
              value={text.matchType}
              onValueChange={pick("matchType")}
              size="sm"
              className="w-28 shrink-0"
              aria-label="Tipo de padrão"
              options={[
                { value: "contains", label: "contém" },
                { value: "regex", label: "regex" },
              ]}
            />
            <input value={text.pattern} onChange={set("pattern")} className={`${field} font-mono text-xs`} aria-label="Padrão" />
          </span>
          <span className="block text-xs text-muted-foreground">Testado na descrição normalizada. As ocorrências já vinculadas continuam.</span>
        </label>
      )}
      {(editing.kind === "amount" || editing.kind === "newCharge") && (
        <label className="block space-y-1">
          <span className="font-medium">Valor esperado</span>
          <span className="flex items-center gap-2">
            <input value={text.amount} onChange={set("amount")} inputMode="decimal" placeholder="0,00" className={`${field} tabular-nums`} aria-label="Valor (R$)" />
            <span className="text-muted-foreground">±</span>
            <input value={text.tolerance} onChange={set("tolerance")} type="number" min={0} max={100} className={`${field} w-20`} aria-label="Variação %" />
            <span className="text-muted-foreground">%</span>
          </span>
          <span className="block text-xs text-muted-foreground">0 para assinaturas; ~30 para contas como luz.</span>
        </label>
      )}
      {editing.kind === "day" && (
        <label className="block space-y-1">
          <span className="font-medium">Quando</span>
          <span className="flex items-center gap-2">
            dia
            <input value={text.day} onChange={set("day")} type="number" min={1} max={31} className={`${field} w-20`} aria-label="Dia" />±
            <input value={text.windowDays} onChange={set("windowDays")} type="number" min={0} max={15} className={`${field} w-20`} aria-label="Margem em dias" />
            dias
          </span>
        </label>
      )}
      {editing.kind === "cadence" && (
        <label className="block space-y-1">
          <span className="font-medium">Repete</span>
          <span className="flex gap-2">
            <OptionSelect
              value={text.cadence}
              onValueChange={pick("cadence")}
              size="sm"
              aria-label="Repete"
              options={[
                { value: "monthly", label: "todo mês" },
                { value: "yearly", label: "todo ano" },
              ]}
            />
            {text.cadence === "yearly" && (
              <OptionSelect
                value={text.month}
                onValueChange={pick("month")}
                size="sm"
                className="w-24 shrink-0"
                aria-label="Mês"
                options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
              />
            )}
          </span>
        </label>
      )}
      {editing.kind === "account" && (
        <label className="block space-y-1">
          <span className="font-medium">Conta</span>
          <OptionSelect
            value={text.accountId || null}
            onValueChange={pick("accountId")}
            size="sm"
            aria-label="Conta"
            noneLabel="Qualquer conta"
            options={accounts.map((a) => ({ value: a.id, label: a.name }))}
          />
        </label>
      )}
      {editing.kind === "category" && (
        <label className="block space-y-1">
          <span className="font-medium">Categoria</span>
          <OptionSelect
            value={text.categoryId || null}
            onValueChange={pick("categoryId")}
            size="sm"
            aria-label="Categoria"
            noneLabel="Nenhuma"
            colored
            searchable
            options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
          />
          <span className="block text-xs text-muted-foreground">Aplicada às ocorrências sem categoria.</span>
        </label>
      )}
      {editing.kind === "start" && (
        <label className="block space-y-1">
          <span className="font-medium">Desde</span>
          <input value={text.startDate} onChange={set("startDate")} type="date" className={`${field} w-44`} />
          <span className="block text-xs text-muted-foreground">Períodos antes disso não contam como atrasados.</span>
        </label>
      )}
      {editing.kind === "name" && (
        <label className="block space-y-1">
          <span className="font-medium">Nome</span>
          <input value={text.name} onChange={set("name")} className={field} />
        </label>
      )}
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex items-center gap-2">
        {editing.kind === "pattern" && item.charges.length > 1 && (
          <Button type="button" size="sm" variant="ghost" className="text-negative" disabled={pending} onClick={removeCharge}>
            Remover cobrança
          </Button>
        )}
        <span className="flex-1" />
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="button" size="sm" disabled={pending} onClick={save}>
          Salvar
        </Button>
      </div>
    </div>
  );
}
