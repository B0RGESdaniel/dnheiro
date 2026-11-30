import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getUpcoming, linkCandidates, type UpcomingMonth, type UpcomingPlan } from "@/features/budget/plan-queries";
import { PlannedExpenseDialog, PlannedExpenseList, type PlannedOptions } from "@/features/planned/components/planned-expenses";
import { listProjectOptions } from "@/features/projects/queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { currentYearMonth, formatYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

const MONTHS = 6;

const FREE_SWATCH = "bg-[color-mix(in_oklch,var(--primary)_30%,var(--bar-soft))]";

export default function UpcomingPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <UpcomingView />
    </Suspense>
  );
}

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;

/** "mai/27". */
const shortLabel = (ym: YearMonth) => `${monthName(ym).slice(0, 3)}/${ym.slice(2, 4)}`;

async function UpcomingView() {
  await requireSession();
  const [upcoming, categories, projects] = await Promise.all([getUpcoming(), listCategoryOptions(), listProjectOptions()]);
  const candidates = await linkCandidates(upcoming.planned);
  const options: PlannedOptions = { categories: categories.map(({ id, name }) => ({ id, name })), projects };

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-muted-foreground">
        Quanto fica livre em cada mês com o que já está contratado: parcelas, recorrentes, gastos previstos e o que os fundos pedem.
      </p>
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {upcoming.months.slice(0, MONTHS).map((m) => (
          <MonthCard key={m.month} data={m} />
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <InstallmentsCard plans={upcoming.plans} months={upcoming.months.slice(0, MONTHS)} />
        <section aria-labelledby="coming" className="card">
          <div className="flex items-baseline gap-2">
            <h2 id="coming" className="flex-1 text-[15px] font-semibold">
              O que vem além das parcelas
            </h2>
            <PlannedExpenseDialog
              month={shiftYearMonth(currentYearMonth(), 1)}
              options={options}
              trigger={
                <button type="button" className="text-sm text-primary hover:underline">
                  + Gasto previsto
                </button>
              }
            />
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Recorrentes cobram todo mês; gastos previstos são pontuais e saem daqui quando você vincula a compra.
          </p>
          <SubHead label="Pontuais" total={upcoming.planned.reduce((s, p) => s + p.amount, 0)} />
          <PlannedExpenseList items={upcoming.planned} candidates={Object.fromEntries(candidates)} options={options} showMonth />
          <SubHead label="Todo mês" total={upcoming.recurring.reduce((s, r) => s + r.expected, 0)} />
          {upcoming.recurring.length === 0 ? (
            <p className="py-1.5 text-sm text-muted-foreground">Nenhum recorrente.</p>
          ) : (
            <ul className="divide-y divide-divider text-sm">
              {[...upcoming.recurring]
                .sort((a, b) => b.expected - a.expected)
                .map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate">
                      {r.name} {r.date && <span className="text-xs text-muted-foreground">dia {Number(r.date.slice(8, 10))}</span>}
                    </span>
                    <span className="tabular-nums">{formatBRL(r.expected)}</span>
                  </li>
                ))}
            </ul>
          )}
          <Link href="/planning/recurring" className="mt-2 inline-block text-sm text-primary hover:underline">
            Gerenciar recorrentes →
          </Link>
        </section>
      </div>
    </div>
  );
}

function SubHead({ label, total }: { label: string; total: number }) {
  return (
    <h3 className="mt-4 mb-1 flex justify-between text-xs tracking-wide text-muted-foreground uppercase">
      <span>{label}</span>
      <span className="tabular-nums">{formatBRL(total)}</span>
    </h3>
  );
}

function MonthCard({ data }: { data: UpcomingMonth }) {
  const fixed = data.recurring + data.installments.amount + data.planned.reduce((s, p) => s + p.amount, 0);
  const { ending } = data.installments;
  const endingTotal = ending.reduce((s, e) => s + e.amount, 0);
  const parts = [
    { value: -(data.carry ?? 0), className: "bg-negative-strong opacity-60" },
    { value: fixed, className: "bg-soft" },
    { value: data.save, className: "bg-primary" },
    { value: Math.max(0, data.free), className: FREE_SWATCH },
  ].filter((p) => p.value > 0);

  return (
    <section aria-label={formatYearMonth(data.month)} className="card">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold capitalize">
          {monthName(data.month)}
          {data.month.endsWith("-01") && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{data.month.slice(0, 4)}</span>}
        </h2>
        <Link href={`/planning?m=${data.month}`} className="text-xs text-primary hover:underline">
          Orçamento →
        </Link>
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">Livre</p>
      <p className={`text-[26px] leading-tight font-medium tabular-nums ${data.free < 0 ? "text-negative" : ""}`}>{formatBRL(data.free)}</p>
      {parts.length > 0 && (
        <div aria-hidden className="mt-2.5 mb-2 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {parts.map((p, i) => (
            <span key={i} className={p.className} style={{ flexGrow: p.value }} />
          ))}
        </div>
      )}
      <ul className="divide-y divide-divider text-[13px]">
        {data.carry !== null && (
          <Line
            label={
              <>
                Vindo de {monthName(shiftYearMonth(data.month, -1)).slice(0, 3)}{" "}
                <span className="text-xs text-muted-foreground">o que {monthName(shiftYearMonth(data.month, -1))} tem livre hoje</span>
              </>
            }
            value={data.carry}
          />
        )}
        <Line
          label={
            <>
              Renda {incomeNote(data) && <span className="text-xs text-muted-foreground">{incomeNote(data)}</span>}
            </>
          }
          value={data.income}
        />
        <Line
          label={
            <>
              Parcelas{" "}
              {data.installments.count > 0 && (
                <span className="text-xs text-muted-foreground">
                  {data.installments.count} {data.installments.count === 1 ? "compra" : "compras"}
                </span>
              )}
            </>
          }
          value={-data.installments.amount}
        />
        <Line label="Recorrentes" value={-data.recurring} />
        {data.planned.map((p) => (
          <Line key={p.id} label={p.name} value={-p.amount} />
        ))}
        <Line label="Guardar" value={-data.save} />
      </ul>
      {ending.length > 0 && (
        <p className="mt-2 text-xs text-positive">
          Última parcela: {ending.map((e) => e.description).join(", ")} (+{formatBRL(endingTotal)} a partir de {monthName(shiftYearMonth(data.month, 1))})
        </p>
      )}
    </section>
  );
}

/** "com férias · 13º" when the month's income has more than the plain salary. */
function incomeNote(data: UpcomingMonth): string | null {
  const notes = [
    data.paychecks.some((p) => p.kind === "vacation") && "férias",
    data.paychecks.some((p) => p.kind === "salary" && p.vacationId !== null) && "salário com dias de férias",
    data.paychecks.some((p) => p.kind.startsWith("thirteenth")) && "13º",
  ].filter(Boolean);
  return notes.length > 0 ? notes.join(" · ") : null;
}

function Line({ label, value }: { label: ReactNode; value: number }) {
  return (
    <li className="flex items-center gap-2 py-1.5">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="tabular-nums">{value === 0 ? <span className="text-muted-foreground">—</span> : formatBRL(value)}</span>
    </li>
  );
}

function InstallmentsCard({ plans, months }: { plans: UpcomingPlan[]; months: UpcomingMonth[] }) {
  const remaining = plans.reduce((s, p) => s + p.remainingAmount, 0);
  const cards = new Map<string, { name: string; color: string; plans: UpcomingPlan[] }>();
  for (const p of plans) {
    const card = cards.get(p.accountId) ?? { ...p.account, plans: [] };
    card.plans.push(p);
    cards.set(p.accountId, card);
  }

  return (
    <section aria-labelledby="installments" className="card">
      <h2 id="installments" className="flex items-baseline gap-2 text-[15px] font-semibold">
        <span className="flex-1">Parcelas que vêm</span>
        <span className="font-medium tabular-nums">{formatBRL(remaining)}</span>
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">O que falta pagar das compras parceladas, no mês de cada parcela.</p>
      <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
        {months.map((m) => (
          <div key={m.month} className="rounded-lg bg-muted px-2 py-1.5 text-xs text-muted-foreground">
            {monthName(m.month).slice(0, 3)}
            <span className="block text-[13px] font-medium text-foreground tabular-nums">{formatBRL(m.installments.amount).replace("R$", "").trim()}</span>
          </div>
        ))}
      </div>
      {plans.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma compra parcelada em andamento.</p>
      ) : (
        [...cards.values()].map((card) => (
          <div key={card.name} className="mt-4">
            <h3 className="flex items-center gap-2 text-[13px] font-medium">
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: card.color }} />
              <span className="flex-1">{card.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {card.plans.length} {card.plans.length === 1 ? "compra" : "compras"}
              </span>
            </h3>
            <ul className="divide-y divide-divider text-[13px]">
              {card.plans.map((p) => (
                <PlanItem key={p.key} plan={p} />
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

function PlanItem({ plan }: { plan: UpcomingPlan }) {
  const end = plan.upcoming.at(-1)!.date.slice(0, 7);
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 py-2">
      <span className="min-w-0 truncate" title={plan.description}>
        {plan.description}{" "}
        <span className="text-xs text-muted-foreground">
          {plan.lastNumber}/{plan.total} · termina {shortLabel(end)}
        </span>
      </span>
      <span className="text-right tabular-nums">
        {formatBRL(plan.amount)}
        <span className="text-xs text-muted-foreground">/mês · falta {formatBRL(plan.remainingAmount)}</span>
      </span>
      <div aria-hidden className="col-span-2 flex gap-0.5">
        {Array.from({ length: plan.total }, (_, i) => (
          <span
            key={i}
            className={`h-1 flex-1 rounded-sm ${i < plan.lastNumber ? "bg-[color-mix(in_oklch,var(--primary)_35%,var(--bar-soft))]" : i === plan.lastNumber ? "bg-primary" : "bg-bar-soft"}`}
          />
        ))}
      </div>
    </li>
  );
}
