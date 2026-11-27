import Link from "next/link";
import type { ReactNode } from "react";
import { formatBRL } from "@/lib/money";
import { METHOD_LABELS, type ForecastItem, type ForecastLine, type MonthForecast } from "../forecast";

const BASIS: Record<ForecastLine["basis"], string> = {
  cap: "teto",
  median6: METHOD_LABELS.median6.toLowerCase(),
  avg3: METHOD_LABELS.avg3.toLowerCase(),
  none: "",
};

function Row({ label, amount, note, href }: { label: ReactNode; amount: number; note?: string; href?: string }) {
  return (
    <li className="flex items-baseline gap-3 py-1.5">
      <span className="flex-1">{href ? <Link href={href} className="hover:underline">{label}</Link> : label}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
      <span className="w-28 text-right tabular-nums">{formatBRL(amount)}</span>
    </li>
  );
}

function CategoryRows({ lines }: { lines: ForecastLine[] }) {
  return lines.map((line) => (
    <Row
      key={line.categoryId ?? "none"}
      label={
        <span className="inline-flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: line.color }} />
          {line.name}
        </span>
      }
      amount={line.amount}
      note={BASIS[line.basis]}
    />
  ));
}

const ItemRows = ({ items, note, href }: { items: ForecastItem[]; note: string; href?: string }) =>
  items.map((item, i) => <Row key={`${item.name}-${i}`} label={item.name} amount={item.amount} note={note} href={href} />);

/** Where a future month's income and expenses come from. */
export function ForecastDetail({
  forecast,
  plannedIn,
  plannedOut,
}: {
  forecast: MonthForecast;
  /** Editors of the entries planned by hand, in and out. */
  plannedIn: ReactNode;
  plannedOut: ReactNode;
}) {
  const { income, expense } = forecast;
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Entradas previstas</h2>
        <ul className="divide-y divide-divider text-sm">
          <CategoryRows lines={income.categories} />
          <ItemRows items={income.recurring} note="recorrente" href="/recurring" />
          <ItemRows items={income.receivable} note="a receber" href="/debts" />
          {income.planned.map((item, i) =>
            item.note ? (
              <Row
                key={`${item.name}-${i}`}
                label={item.name}
                amount={item.amount}
                note={item.note}
                href={item.note === "projeto" ? "/projects" : "/budget#salary-extras"}
              />
            ) : null,
          )}
        </ul>
        {income.categories.length + income.recurring.length + income.receivable.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhuma entrada estimada. Escolha o método de projeção de cada categoria em Categorias.</p>
        )}
        <h3 className="pt-2 text-sm font-semibold">Entradas planejadas à mão</h3>
        {plannedIn}
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Saídas previstas</h2>
        <ul className="divide-y divide-divider text-sm">
          {expense.fixed > 0 && <Row label="Recorrentes" amount={expense.fixed} href="/recurring" />}
          {expense.installments > 0 && <Row label="Parcelas" amount={expense.installments} href="/bills" />}
          <ItemRows items={expense.payable} note="a pagar" href="/debts" />
          {expense.planned.map((item, i) =>
            item.note ? <Row key={`${item.name}-${i}`} label={item.name} amount={item.amount} note={item.note} href="/projects" /> : null,
          )}
          <CategoryRows lines={expense.categories} />
        </ul>
        <p className="text-xs text-muted-foreground">
          Cada categoria soma o teto do orçamento ou o histórico dela, descontado o que já está em recorrentes e parcelas.
        </p>
        <h3 className="pt-2 text-sm font-semibold">Saídas planejadas à mão</h3>
        {plannedOut}
      </section>
    </div>
  );
}
