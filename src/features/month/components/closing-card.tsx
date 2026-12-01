import { X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import type { PlanMonth } from "@/features/budget/plan-queries";
import { formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { dismissClosing } from "../actions";
import { closingFunds, closingSurprises } from "../closing";

const monthName = (data: PlanMonth) => formatYearMonth(data.month).split(" ")[0]!;
const capitalized = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/**
 * The month that ended, on top of Início in the first days of the new one: what it left for this
 * month and why, said plainly (a month that ended short is a fact, not an alarm).
 */
export function ClosingCard({ closed, current }: { closed: PlanMonth; current: PlanMonth }) {
  const name = capitalized(monthName(closed));
  const carry = current.carry?.amount ?? null;
  const fits = Math.max(0, closed.capacity);
  const overSaved = closed.saved - fits;
  const spent = closed.plan.spent;
  const target = closed.target.amount;
  const funds = closingFunds(closed.funds.map((f) => ({ id: f.id, name: f.name, color: f.color, deposited: f.deposited, asked: f.monthly.amount })));
  const surprises = closingSurprises(closed.caps.map((c) => ({ ...c, cap: c.value?.amount ?? null })));
  const saving = current.capacity > 0 ? <>e ainda cabe guardar <b className="font-medium">{formatBRL(current.capacity)}</b></> : "e não sobra para guardar";

  return (
    <section aria-labelledby="closing-title" className="card @container">
      <div className="flex items-start gap-3">
        <h2 id="closing-title" className="flex-1 text-[13px] font-medium text-soft">
          {name} fechou
        </h2>
        <form action={dismissClosing.bind(null, closed.month)}>
          <button
            type="submit"
            aria-label={`Dispensar o fechamento de ${monthName(closed)}`}
            className="-m-1 inline-flex items-center gap-1 rounded-md p-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X aria-hidden className="size-3.5" />
            Dispensar
          </button>
        </form>
      </div>
      {carry !== null && (
        <p className="mt-2.5 max-w-[68ch] text-[17px] leading-snug text-pretty tabular-nums">
          {carry < 0 ? (
            <>
              {name} terminou <b className="font-medium">{formatBRL(-carry)}</b> abaixo. A renda de {monthName(current)} cobre isso antes do gasto alvo, {saving}.
            </>
          ) : (
            <>
              {name} deixou <b className="font-medium">{formatBRL(carry)}</b> para {monthName(current)}, {saving}.
            </>
          )}
        </p>
      )}

      {/* Three columns only when the card is wide enough for the fund names; stacked below that. */}
      <div className="mt-4 grid border-t border-divider tabular-nums @3xl:grid-cols-[1fr_1.15fr_1fr]">
        <Column title="Dia a dia">
          <Amount value={spent}>de {formatBRL(target)} do alvo</Amount>
          <span aria-hidden className="mt-2 mb-1.5 block h-1.5 overflow-hidden rounded-full bg-bar-soft">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${target > 0 ? Math.min(100, (spent / target) * 100) : 100}%` }} />
          </span>
          <p className={`text-xs ${spent > target ? "text-warning" : "text-positive"}`}>
            {spent > target ? `${formatBRL(spent - target)} acima do alvo` : `${formatBRL(target - spent)} abaixo do alvo`}
          </p>
        </Column>

        <Column title="Guardado">
          <Amount value={closed.saved}>aplicado · {fits > 0 ? `cabiam ${formatBRL(fits)}` : "não cabia guardar"}</Amount>
          {overSaved > 0 && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Os {formatBRL(overSaved)} a mais saíram do saldo{carry !== null && carry < 0 && spent <= target ? ": é daí que vem o fechamento abaixo." : "."}
            </p>
          )}
          {funds.length > 0 && (
            <ul className="mt-2 divide-y divide-divider text-[13px]">
              {funds.map((f) => (
                <li key={f.id} className="grid grid-cols-[1fr_auto] gap-x-2.5 gap-y-0.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ColorDot color={f.color} className="size-2" />
                    <span className="truncate">{f.name}</span>
                  </span>
                  <span>
                    {formatBRL(f.deposited)}
                    {f.asked > 0 && <span className="text-muted-foreground"> de {formatBRL(f.asked)}</span>}
                  </span>
                  {f.asked > 0 && (
                    <span className={`col-span-2 text-xs ${f.short > 0 ? "text-muted-foreground" : "text-positive"}`}>
                      {f.short > 0 ? `ficou ${formatBRL(f.short)} abaixo do que a meta pedia` : "pedido do mês cumprido"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Column>

        <Column title="Categorias e surpresas">
          {surprises.length === 0 ? (
            <p className="mt-1 text-[13px] text-muted-foreground">Nenhuma categoria passou do teto nem fugiu da média.</p>
          ) : (
            <ul className="mt-1 divide-y divide-divider text-[13px]">
              {surprises.map((s) => (
                <li key={s.categoryId} className="grid grid-cols-[1fr_auto] gap-x-2.5 gap-y-0.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ColorDot color={s.color} className="size-2" />
                    <span className="truncate">{s.name}</span>
                  </span>
                  <span>{formatBRL(s.spent)}</span>
                  <span className="col-span-2 text-xs text-muted-foreground">
                    {s.kind === "over-cap" ? (
                      <>
                        <span className="text-warning">{formatBRL(s.over)} acima</span> do teto de {formatBRL(s.cap)}
                      </>
                    ) : (
                      `${s.ratio.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}× a média de 3 meses (${formatBRL(s.average)}), sem teto`
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Column>
      </div>

      <p className="mt-3 text-right text-[13px]">
        <Link href={`/planning?m=${closed.month}`} className="text-primary hover:underline">
          Ver {monthName(closed)} no Orçamento ›
        </Link>
      </p>
    </section>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-divider pt-3.5 pb-1 not-first:mt-2 not-first:border-t @3xl:pr-5 @3xl:not-first:mt-0 @3xl:not-first:border-t-0 @3xl:not-first:border-l @3xl:not-first:pl-5">
      <h3 className="text-xs font-normal text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function Amount({ value, children }: { value: number; children: ReactNode }) {
  return (
    <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
      <span className="text-xl font-medium tracking-tight">{formatBRL(value)}</span>
      <span className="text-[13px] text-muted-foreground">{children}</span>
    </p>
  );
}
