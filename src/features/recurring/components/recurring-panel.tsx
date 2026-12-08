"use client";

import { usePrivacy } from "@/features/privacy/use-privacy";
import { maskMoney } from "@/features/privacy/privacy";
import { Ellipsis } from "lucide-react";
import { useState, useTransition } from "react";
import { PanelFigure, PanelNote, PanelProp, PanelProps, PanelSection, PanelTop, PropValue, propButton } from "@/components/detail-panel";
import { OptionSelect } from "@/components/option-select";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate, formatShortDate, formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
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
import type { RecurringInput } from "../schema";
import { Money } from "@/features/privacy/components/money";
import { RecurringForm } from "./recurring-form";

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

/**
 * The panel's "⋯": editing the amount, day and identification rule, ending (or reactivating) and deleting.
 * The category is a property in the body. The dialogs live outside the menu, which unmounts on close.
 */
export function RecurringActions({ item, accounts, categories }: { item: RecurringListItem; accounts: Option[]; categories: Option[] }) {
  const { pending, error, run } = useAction();
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<"rule" | null>(null);
  const close = () => setDialog(null);
  return (
    <>
      {error && <span className="truncate text-xs text-destructive">{error}</span>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-xs" aria-label="Mais ações" disabled={pending}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={() => setDialog("rule")}>Editar valor, dia e identificação</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(() => setRecurringEnded(item.id, !item.endedAt))}>
            {item.endedAt ? "Reativar recorrente" : "Encerrar recorrente"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={async () => {
              const confirmed = await confirm({
                title: `Excluir "${item.name}"?`,
                description: "As transações continuam, só deixam de ser ocorrências.",
                action: "Excluir",
                destructive: true,
              });
              if (confirmed) run(() => deleteRecurring(item.id));
            }}
          >
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialog === "rule"} onOpenChange={(open) => !open && close()}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Editar &ldquo;{item.name}&rdquo;</DialogTitle>
            <DialogDescription>Valor, dia e como as transações são reconhecidas. As ocorrências já vinculadas continuam.</DialogDescription>
          </DialogHeader>
          {dialog === "rule" && (
            <RecurringForm
              defaults={toInput(item)}
              accounts={accounts}
              categories={categories}
              submitLabel="Salvar"
              onSubmit={(input) => updateRecurring(item.id, input)}
              onDone={close}
              onCancel={close}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CategoryDialog({ item, categories, onClose }: { item: RecurringListItem; categories: Option[]; onClose: () => void }) {
  const { pending, error, run } = useAction();
  const [categoryId, setCategoryId] = useState<string | null>(item.categoryId);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Categoria de &ldquo;{item.name}&rdquo;</DialogTitle>
          <DialogDescription>Aplicada às ocorrências sem categoria.</DialogDescription>
        </DialogHeader>
        <OptionSelect
          value={categoryId}
          onValueChange={setCategoryId}
          aria-label="Categoria"
          noneLabel="Nenhuma"
          colored
          searchable
          options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={pending} onClick={() => run(() => updateRecurring(item.id, { ...toInput(item), categoryId }), onClose)}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The category, a property of the panel: opens the dialog to change it. */
function CategoryProp({ item, categories }: { item: RecurringListItem; categories: Option[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={propButton} onClick={() => setOpen(true)}>
        <PropValue dot={item.categoryColor} muted={!item.categoryName} edit>
          {item.categoryName ?? "Nenhuma"}
        </PropValue>
      </button>
      {open && <CategoryDialog item={item} categories={categories} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The recurring item's panel: the amount and its schedule, what is late, the periods, properties and occurrences. */
export function RecurringPanel({
  item,
  late,
  timeline,
  years,
  currentYear,
  categories,
}: {
  item: RecurringListItem;
  late: PanelLate[];
  timeline: TimelinePoint[];
  years: { year: string; amount: number; periods: number }[];
  currentYear: string;
  categories: Option[];
}) {
  const { pending, error, run } = useAction();
  const confirm = useConfirm();
  const hidden = usePrivacy();
  const chargeAmount = new Map(item.charges.map((c) => [c.id, c.expectedAmount]));
  const monthly = item.cadence === "monthly";
  const thisYear = years.find((y) => y.year === currentYear);

  return (
    <div className={`text-sm ${pending ? "opacity-60" : ""}`}>
      <PanelTop
        name={item.name}
        dot={item.categoryColor}
        label={monthly ? "Por mês" : "Por ano"}
        figure={<PanelFigure cents={item.expectedAmount} />}
        note={
          item.endedAt
            ? `encerrado em ${formatShortDate(item.endedAt)}`
            : monthly
              ? `todo dia ${item.day}`
              : `todo ano em ${item.day} ${MONTHS[(item.month ?? 1) - 1]}`
        }
      />

      {late.length > 0 && (
        <div className="mt-4 flex flex-col gap-3">
          {late.map((entry) => (
            <LateBlock key={entry.period} item={item} entry={entry} />
          ))}
        </div>
      )}

      {timeline.length > 0 && (
        <PanelSection>
          <Timeline points={timeline} currentYear={currentYear} />
          {thisYear && (
            <PanelNote>
              <Money cents={thisYear.amount} /> em {currentYear}.
            </PanelNote>
          )}
        </PanelSection>
      )}

      <PanelSection>
        <PanelProps>
          <PanelProp label="Categoria">
            <CategoryProp item={item} categories={categories} />
          </PanelProp>
          <PanelProp label="Conta">
            <PropValue muted={!item.accountName}>{item.accountName ?? "Qualquer conta"}</PropValue>
          </PanelProp>
          {item.charges.length > 1 && (
            <PanelProp label="Cobranças">
              <PropValue>{item.charges.length}</PropValue>
            </PanelProp>
          )}
        </PanelProps>
      </PanelSection>

      <PanelSection title="Transações" count={item.occurrences.length}>
        {item.occurrences.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma ocorrência reconhecida ainda.</p>
        ) : (
          <ul>
            {item.occurrences.map((o) => {
              const expected = o.chargeId ? chargeAmount.get(o.chargeId) : undefined;
              const differs = expected !== undefined && Math.abs(o.amount) !== expected;
              return (
                <li key={o.id} className="group flex items-center gap-2.5 py-1.5 text-[13px]">
                  <span className="w-11 shrink-0 text-muted-foreground tabular-nums">{formatShortDate(o.date)}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={o.description}>
                    {o.description}
                  </span>
                  <Button
                    variant="link"
                    className="h-auto p-0 text-xs font-normal text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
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
                  <span
                    className={`shrink-0 tabular-nums ${differs ? "text-warning" : ""}`}
                    title={differs ? `Diferente do valor esperado (${hidden ? maskMoney(expected, "brl") : formatBRL(expected)})` : undefined}
                  >
                    <Money cents={Math.abs(o.amount)} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </PanelSection>

      {error && <p className="mt-4 text-destructive">{error}</p>}
    </div>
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
    <div className={`space-y-2.5 rounded-xl bg-warning-soft p-3.5 ${pending ? "opacity-60" : ""}`}>
      <p>
        <span className="text-warning">Não veio em {name}</span>{" "}
        <span className="text-muted-foreground tabular-nums">(esperado {formatShortDate(entry.expected)}, <Money cents={entry.amount} />)</span>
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
                <span className="tabular-nums"><Money cents={Math.abs(tx.amount)} /></span>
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

const BOX: Record<TimelinePoint["state"], string> = {
  paid: "bg-positive",
  late: "border-[1.5px] border-warning",
  skipped: "border border-dashed border-input",
  open: "border border-dashed border-input",
  current: "border border-faint bg-sunken",
  future: "border border-input bg-sunken",
};

const STATE_LABEL: Record<TimelinePoint["state"], string> = {
  paid: "pago",
  late: "não veio",
  skipped: "não teve",
  open: "sem ocorrência",
  current: "atual",
  future: "a vir",
};

/** One box per period: green when paid, an orange ring when it didn't come, dashed when there was none. */
function Timeline({ points, currentYear }: { points: TimelinePoint[]; currentYear: string }) {
  return (
    <ol className="grid grid-cols-6 gap-1.5">
      {points.map((p) => (
        <li key={p.period} title={`${periodName(p.period)}: ${STATE_LABEL[p.state]}`} className="flex flex-col items-center gap-1.5">
          <span aria-hidden className={`h-7 w-full rounded-md ${BOX[p.state]}`} />
          <span className={`text-[11px] ${p.state === "current" ? "text-foreground" : "text-muted-foreground"}`}>{periodShort(p.period, currentYear)}</span>
          <span className="sr-only">{STATE_LABEL[p.state]}</span>
        </li>
      ))}
    </ol>
  );
}
