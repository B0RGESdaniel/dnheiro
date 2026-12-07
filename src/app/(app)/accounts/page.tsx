import Link from "next/link";
import { Fragment, Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { BigAmount, DetailPanel, PanelSection, LoadingWithPanel } from "@/components/detail-panel";
import { AccountDialog } from "@/features/accounts/components/account-form";
import { InvestmentToggle } from "@/features/accounts/components/investment-toggle";
import { listAccountOverviews, listAccounts, listRecentTransactions, type AccountOverview } from "@/features/accounts/queries";
import { BillCard, BillStatusBadge } from "@/features/bills/components/bill-card";
import { listBills, listOpenBillItems } from "@/features/bills/queries";
import type { BillParts } from "@/features/cash-flow/projection";
import { getCardForecast } from "@/features/cash-flow/queries";
import { listDayTotals } from "@/features/investments/queries";
import { cardToPay, openBillDue } from "@/features/accounts/overview";
import { listCardOverviews, type CardOverview } from "@/features/accounts/overview-queries";
import { BalanceChart } from "@/features/net-worth/components/balance-chart";
import { NetWorthCard, NetWorthSettings } from "@/features/net-worth/components/net-worth-card";
import {
  cardDebtOf,
  changeSince,
  netWorthSeries,
  RANGE_LABELS,
  RANGE_PHRASES,
  RANGES,
  rangeStart,
  type BalancePoint,
  type NetWorthView,
  type Range,
} from "@/features/net-worth/net-worth";
import { listAccountHistory, listInvestments } from "@/features/net-worth/queries";
import { OPEN_BILL } from "@/features/transactions/filters";
import { addMonths, formatAgo, formatDateTime, formatShortDate, todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";
import { Button } from "@/components/ui/button";

export default function AccountsPage({ searchParams }: PageProps<"/accounts">) {
  return (
    <Suspense fallback={<LoadingWithPanel />}>
      <AccountsView searchParams={searchParams} />
    </Suspense>
  );
}

/** The chart's key for the investments' total (holdings); accounts use their id. */
const INVESTMENTS = "investments";
/** Items of the open bill listed in the panel. */
const OPEN_ITEMS = 8;
/** Projected bills after the open one. */
const UPCOMING = 3;

type State = { range: Range; view: NetWorthView; hidden: string[]; account: string | null; card: string | null };

function hrefFor(state: State, change: Partial<State> = {}): string {
  const next = { ...state, ...change };
  const params = new URLSearchParams();
  if (next.range !== "3m") params.set("range", next.range);
  if (next.view !== "net") params.set("view", next.view);
  if (next.hidden.length > 0) params.set("hide", next.hidden.join(","));
  if (next.account) params.set("a", next.account);
  if (next.card) params.set("card", next.card);
  const query = params.toString();
  return query ? `/accounts?${query}` : "/accounts";
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
const signed = (cents: number) => (
  <>
    {cents > 0 && "+"}
    <Money cents={cents} />
  </>
);
const tone = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "text-muted-foreground");

async function AccountsView({ searchParams }: Pick<PageProps<"/accounts">, "searchParams">) {
  await requireSession();
  const params = await searchParams;
  const today = todayInSaoPaulo();
  const [accounts, cards, history, investmentDays, holdings] = await Promise.all([
    listAccountOverviews(),
    listCardOverviews(),
    listAccountHistory(),
    listDayTotals(),
    listInvestments(),
  ]);
  const rangeParam = one(params.range);
  const state: State = {
    range: RANGES.includes(rangeParam as Range) ? (rangeParam as Range) : "3m",
    view: one(params.view) === "split" ? "split" : "net",
    hidden: (one(params.hide) ?? "").split(",").filter(Boolean),
    account: accounts.some((a) => a.id === one(params.a) && a.type === "checking") ? one(params.a)! : null,
    card: cards.some((c) => c.id === one(params.card)) ? one(params.card)! : null,
  };

  const checking = accounts.filter((a) => a.type === "checking");
  const holdingsTotal = holdings.reduce((s, h) => s + h.balance, 0);
  // What can go in the chart: each account and the holdings' total, with today's value.
  const items: ChartItem[] = [
    ...checking.map((a) => ({ key: a.id, name: a.name, color: a.color, now: a.balance ?? 0, points: history.get(a.id) ?? [] })),
    { key: INVESTMENTS, name: "Investimentos", color: "var(--positive)", now: holdingsTotal, points: investmentDays },
    ...cards.map((c) => ({ key: c.id, name: c.name, color: c.color, now: -cardDebtOf([c]), points: history.get(c.id) ?? [] })),
  ];
  const shown = items.filter((i) => !state.hidden.includes(i.key));
  const series = netWorthSeries(
    shown.map((i) => i.points),
    rangeStart(state.range, today),
  );
  const assets = shown.reduce((s, i) => s + Math.max(0, i.now), 0);
  const debts = shown.reduce((s, i) => s - Math.min(0, i.now), 0);
  const toggleHref = (key: string) =>
    hrefFor(state, { hidden: state.hidden.includes(key) ? state.hidden.filter((k) => k !== key) : [...state.hidden, key] });
  const hiddenItems = items.filter((i) => state.hidden.includes(i.key));

  const cashAccounts = checking.filter((a) => !a.countsAsInvestment);
  const toPay = cards.reduce((s, c) => s + cardToPay(c), 0);
  // Each account's sparkline and change follow the chart's range.
  const from = rangeStart(state.range, today);
  const inRange = (points: BalancePoint[]) => (from ? points.filter((p) => p.date >= from) : points);
  const changeInRange = (points: BalancePoint[]) => changeSince(points, from ?? points[0]?.date ?? today);
  const selectedAccount = checking.find((a) => a.id === state.account);
  const selectedCard = cards.find((c) => c.id === state.card);
  const selectedId = (selectedAccount ?? selectedCard)?.id;
  const closed = { ...state, account: null, card: null };

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <section aria-label="Patrimônio" className="card tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[13px] font-medium text-soft">Patrimônio</h2>
              <nav aria-label="Período" className="ml-auto inline-flex rounded-lg border border-border bg-sunken p-0.5 text-[12.5px]">
                {RANGES.map((range) => (
                  <Link
                    key={range}
                    href={hrefFor(state, { range })}
                    scroll={false}
                    aria-current={state.range === range ? "true" : undefined}
                    className={`rounded-md px-2.5 py-0.5 ${state.range === range ? "bg-card text-foreground shadow-sm" : "text-soft hover:text-foreground"}`}
                  >
                    {RANGE_LABELS[range]}
                  </Link>
                ))}
              </nav>
              <NetWorthSettings
                view={state.view}
                viewHrefs={{ net: hrefFor(state, { view: "net" }), split: hrefFor(state, { view: "split" }) }}
                items={items.map((i) => ({ key: i.key, name: i.name, color: i.color, now: i.now, shown: !state.hidden.includes(i.key), href: toggleHref(i.key) }))}
              />
            </div>
            <NetWorthCard data={series} view={state.view} now={{ assets, debts }} period={RANGE_PHRASES[state.range]} />
            {hiddenItems.length > 0 && (
              <p className="mt-3 text-[12.5px] text-muted-foreground">
                Fora do patrimônio: {hiddenItems.map((i) => i.name).join(", ")} ·{" "}
                <Link href={hrefFor(state, { hidden: [] })} scroll={false} className="text-primary hover:underline">
                  incluir de volta
                </Link>
              </p>
            )}
          </section>

          <section aria-label="Contas" className="card tabular-nums">
            <h2 className="flex justify-between text-[13px] font-medium text-soft">
              Contas <span><Money cents={cashAccounts.reduce((s, a) => s + (a.balance ?? 0), 0)} /></span>
            </h2>
            {cashAccounts.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">Nenhuma conta corrente.</p>
            ) : (
              <ul className="mt-1.5">
                {cashAccounts.map((account) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    points={inRange(history.get(account.id) ?? [])}
                    change={changeInRange(history.get(account.id) ?? [])}
                    period={RANGE_PHRASES[state.range]}
                    excluded={state.hidden.includes(account.id)}
                    href={hrefFor(state, { account: state.account === account.id ? null : account.id, card: null })}
                    selected={state.account === account.id}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Cartões" className="card tabular-nums">
            <h2 className="flex justify-between text-[13px] font-medium text-soft">
              Cartões <span>a pagar <Money cents={toPay} /></span>
            </h2>
            {cards.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">Nenhum cartão.</p>
            ) : (
              <ul className="mt-1.5">
                {cards.map((card) => (
                  <CardRows
                    key={card.id}
                    card={card}
                    today={today}
                    href={hrefFor(state, { card: state.card === card.id ? null : card.id, account: null })}
                    selected={state.card === card.id}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        <DetailPanel
          title={selectedCard ? "Cartão" : "Conta"}
          actions={selectedId && <EditAccount id={selectedId} />}
          closeHref={hrefFor(closed)} hint="Clique numa conta para ver o saldo ao longo do tempo, ou num cartão para ver as faturas.">
          {selectedAccount ? (
            <AccountDetail account={selectedAccount} points={history.get(selectedAccount.id) ?? []} />
          ) : selectedCard ? (
            <CardDetail card={selectedCard} today={today} />
          ) : null}
        </DetailPanel>
      </div>
    </div>
  );
}

type ChartItem = { key: string; name: string; color: string; now: number; points: BalancePoint[] };

function RowLink({ href, selected, children }: { href: string; selected: boolean; children: ReactNode }) {
  return (
    <li className="border-t border-divider first:border-t-0">
      <Link
        href={href}
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={`-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_6rem_6.5rem_7rem] ${selected ? "bg-brand-soft" : "hover:bg-sunken"}`}
      >
        {children}
      </Link>
    </li>
  );
}

function NameCell({ name, color, sub }: { name: string; color: string; sub: string }) {
  return (
    <span className="min-w-0">
      <span className="flex items-center gap-1.5 font-medium">
        <ColorDot color={color} className="size-2" />
        <span className="truncate">{name}</span>
      </span>
      <span className="block truncate pl-3.5 text-xs text-muted-foreground">{sub}</span>
    </span>
  );
}

function AccountRow({
  account,
  points,
  change,
  period,
  excluded,
  href,
  selected,
}: {
  account: AccountOverview;
  points: BalancePoint[];
  change: number | null;
  period: string;
  excluded: boolean;
  href: string;
  selected: boolean;
}) {
  const updated = account.balanceUpdatedAt ? `atualizado ${formatAgo(account.balanceUpdatedAt)}` : "sem saldo do banco";
  const sub = `${account.institution} · ${updated}${excluded ? " · fora do patrimônio" : ""}`;
  return (
    <RowLink href={href} selected={selected}>
      <NameCell name={account.name} color={account.color} sub={sub} />
      <span className="max-sm:hidden">{points.length > 1 && <BalanceChart data={points} sparkline />}</span>
      <span className={`text-right text-[12.5px] max-sm:hidden ${change === null ? "text-muted-foreground" : tone(change)}`} title={`Variação ${period}`}>
        {change === null ? "—" : signed(change)}
      </span>
      <span className="text-right font-medium">{account.balance === null ? "—" : <Money cents={account.balance} />}</span>
    </RowLink>
  );
}

/** The card's open bill, then each closed one still unpaid. */
function CardRows({ card, today, href, selected }: { card: CardOverview; today: IsoDate; href: string; selected: boolean }) {
  const due = openBillDue(card, today);
  const dates = [card.expectedClose && `fecha ${formatShortDate(card.expectedClose)}`, due && `vence ${formatShortDate(due)}`].filter(Boolean).join(" · ");
  return (
    <>
      <RowLink href={href} selected={selected}>
        <NameCell name={card.name} color={card.color} sub={`fatura atual${dates ? ` · ${dates}` : ""}`} />
        <span className="max-sm:hidden" />
        <span className="text-right max-sm:hidden">
          <BillStatusBadge status="open" />
        </span>
        <span className="text-right font-medium"><Money cents={card.openAmount} /></span>
      </RowLink>
      {card.unpaid.map((bill) => (
        <RowLink key={bill.id} href={href} selected={selected}>
          <NameCell name={card.name} color={card.color} sub={`fatura fechada · vence ${formatShortDate(bill.dueDate)}`} />
          <span className="max-sm:hidden" />
          <span className="text-right max-sm:hidden">
            <BillStatusBadge status="closed" overdue={bill.overdue} />
          </span>
          <span className={`text-right font-medium ${bill.overdue ? "text-negative" : ""}`}><Money cents={bill.owed} /></span>
        </RowLink>
      ))}
    </>
  );
}

/** Editing (name, color, card days, Open Finance connection, deleting) opens from the panel. */
async function EditAccount({ id }: { id: string }) {
  const account = (await listAccounts()).find((a) => a.id === id);
  if (!account) return null;
  return (
    <AccountDialog
      type={account.type}
      account={account}
      trigger={
        <Button variant="outline" size="sm">
          Editar
        </Button>
      }
    />
  );
}

async function AccountDetail({ account, points }: { account: AccountOverview; points: BalancePoint[] }) {
  const recent = await listRecentTransactions(account.id);
  return (
    <div className="tabular-nums">
      <h2 className="flex items-center gap-2 text-[17px] font-semibold">
        <ColorDot color={account.color} />
        {account.name}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {account.institution} · conta corrente
        {account.balanceUpdatedAt && ` · atualizado ${formatDateTime(account.balanceUpdatedAt)}`}
      </p>
      {account.balance === null ? (
        <p className="mt-3 text-[13px] text-muted-foreground">Conta sem saldo do banco (importada por arquivo).</p>
      ) : (
        <BigAmount cents={account.balance} />
      )}
      {points.length > 1 ? (
        <BalanceChart data={points} />
      ) : (
        <p className="text-xs text-muted-foreground">O gráfico do saldo aparece depois de duas sincronizações em dias diferentes.</p>
      )}
      {account.balance !== null && (
        <PanelSection title="Investimento">
          <InvestmentToggle accountId={account.id} value={account.countsAsInvestment} />
        </PanelSection>
      )}
      <PanelSection
        title="Últimas transações"
        aside={
          <Link href={`/transactions?account=${account.id}`} className="text-xs text-primary hover:underline">
            Ver todas ›
          </Link>
        }
      >
        {recent.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma.</p>
        ) : (
          <ul className="text-[13px]">
            {recent.map((t) => (
              <li key={t.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-2 border-t border-divider py-1.5 first:border-t-0">
                <span className="text-muted-foreground">{formatShortDate(t.date)}</span>
                <span className="truncate">{t.description}</span>
                <span className={t.amount > 0 ? "text-positive" : ""}><Money cents={t.amount} /></span>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </div>
  );
}

/** "parcelas R$ 340 · recorrentes R$ 55", leaving out what's zero. */
function partsNote(parts: BillParts) {
  return (
    [
      ["compras", parts.open],
      ["parcelas", parts.installments],
      ["recorrentes", parts.fixed],
    ] as const
  )
    .filter(([, value]) => value > 0)
    .map(([label, value], i) => (
      <Fragment key={label}>
        {i > 0 && " · "}
        {label} <Money cents={value} />
      </Fragment>
    ));
}

async function CardDetail({ card, today }: { card: CardOverview; today: IsoDate }) {
  const [items, forecast, bills] = await Promise.all([
    listOpenBillItems(card.id),
    getCardForecast(card.id, addMonths(today, UPCOMING + 2)),
    listBills(card.id),
  ]);
  const due = openBillDue(card, today);
  const upcoming = forecast?.slice(1, 1 + UPCOMING) ?? [];
  return (
    <div className="tabular-nums">
      <h2 className="flex items-center gap-2 text-[17px] font-semibold">
        <ColorDot color={card.color} />
        {card.name}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {card.closingDay && card.dueDay ? `fecha dia ${card.closingDay} · vence dia ${card.dueDay}` : "sem dias de fechamento e vencimento"}
      </p>

      <p className="mt-3 flex items-center gap-2 text-[13px] text-soft">
        Fatura atual <BillStatusBadge status="open" />
      </p>
      <BigAmount cents={card.openAmount} />
      <p className="text-xs text-muted-foreground">
        {[card.expectedClose && `fecha ${formatShortDate(card.expectedClose)}`, due && `vence ${formatShortDate(due)}`, `${card.purchaseCount} ${card.purchaseCount === 1 ? "compra" : "compras"}`, card.pendingCount > 0 && `${card.pendingCount} pendentes`]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {card.balance !== null && (
        <div className="mt-3 rounded-lg border border-divider bg-sunken px-2.5 py-2">
          <p className="text-xs text-muted-foreground">Saldo devedor (banco)</p>
          <p className="font-semibold"><Money cents={-card.balance} /></p>
          <p className="text-xs text-muted-foreground">inclui as parcelas futuras; é o que entra no patrimônio</p>
        </div>
      )}

      <PanelSection
        title="Itens da fatura atual"
        aside={
          <Link href={`/transactions?account=${card.id}&bill=${OPEN_BILL}`} className="text-xs text-primary hover:underline">
            Ver todos ›
          </Link>
        }
      >
        {items.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma compra ainda.</p>
        ) : (
          <ul className="text-[13px]">
            {items.slice(0, OPEN_ITEMS).map((t) => (
              <li key={t.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-2 border-t border-divider py-1.5 first:border-t-0">
                <span className="text-muted-foreground">{formatShortDate(t.date)}</span>
                <span className="truncate">
                  {t.description}
                  {t.installmentNumber && t.installmentTotal && (
                    <span className="ml-1.5 rounded bg-muted px-1.5 py-px text-[11px] text-soft">
                      {t.installmentNumber}/{t.installmentTotal}
                    </span>
                  )}
                </span>
                <span className={t.amount > 0 ? "text-positive" : ""}><Money cents={-t.amount} /></span>
              </li>
            ))}
            {items.length > OPEN_ITEMS && <li className="pt-1 text-xs text-muted-foreground">e mais {items.length - OPEN_ITEMS}</li>}
          </ul>
        )}
      </PanelSection>

      <PanelSection title="Próximas faturas">
        {forecast === null ? (
          <p className="text-[13px] text-muted-foreground">
            Defina o dia de fechamento e de vencimento em Editar para prever as faturas.
          </p>
        ) : (
          <>
            <ul className="text-[13px]">
              {upcoming.map(({ cycle, parts, total }) => (
                <li key={cycle.due} className="flex items-baseline gap-2 border-t border-divider py-1.5 first:border-t-0">
                  <span className="min-w-0 flex-1">
                    vence {formatShortDate(cycle.due)}
                    {total > 0 && <span className="text-xs text-muted-foreground"> · {partsNote(parts)}</span>}
                  </span>
                  <span><Money cents={total} /></span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-xs text-muted-foreground">
              O que já está comprometido: parcelas que faltam e recorrentes no cartão. Compras novas não entram.{" "}
              <Link href="/recurring" className="text-primary hover:underline">
                Parcelas em Recorrentes ›
              </Link>
            </p>
          </>
        )}
      </PanelSection>

      <PanelSection title="Histórico">
        {bills.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma fatura fechada ainda.</p>
        ) : (
          <ul>
            {bills.map((bill) => (
              <BillCard key={bill.id} bill={bill} today={today} />
            ))}
          </ul>
        )}
      </PanelSection>
    </div>
  );
}
