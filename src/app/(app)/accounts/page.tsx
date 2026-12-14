import { EmptyState } from "@/components/empty-state";
import Link from "next/link";
import { Fragment, Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { Segmented } from "@/components/segmented";
import { DetailPanel, LoadingWithPanel, PanelFigure, PanelNote, PanelProp, PanelProps, PanelSection, PanelTop, PanelTxRows, PropValue } from "@/components/detail-panel";
import { AccountActions } from "@/features/accounts/components/account-actions";
import { InvestmentToggle } from "@/features/accounts/components/investment-toggle";
import { listAccountOverviews, listAccounts, listRecentTransactions, type AccountOverview } from "@/features/accounts/queries";
import { BillPayments, BillStatusBadge } from "@/features/bills/components/bill-card";
import { listBillItems, listBills, listOpenBillItems } from "@/features/bills/queries";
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
  availableRanges,
  historyStart,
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

/** `bill`: the card bill on screen in its panel (a closed bill's id, or `f:<due>` for a forecast one); null is the open one. */
type State = { range: Range; view: NetWorthView; hidden: string[]; account: string | null; card: string | null; bill: string | null };

function hrefFor(state: State, change: Partial<State> = {}): string {
  const next = { ...state, ...change };
  const params = new URLSearchParams();
  if (next.range !== "3m") params.set("range", next.range);
  if (next.view !== "net") params.set("view", next.view);
  if (next.hidden.length > 0) params.set("hide", next.hidden.join(","));
  if (next.account) params.set("a", next.account);
  if (next.card) params.set("card", next.card);
  if (next.card && next.bill) params.set("bill", next.bill);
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
    bill: one(params.bill) ?? null,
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
  // A range the history does not reach is off; the chart then shows all of it (the URL keeps the choice).
  const ranges = availableRanges(historyStart(shown.map((i) => i.points)), today);
  const range = ranges.includes(state.range) ? state.range : "all";
  const series = netWorthSeries(
    shown.map((i) => i.points),
    rangeStart(range, today),
  );
  const assets = shown.reduce((s, i) => s + Math.max(0, i.now), 0);
  const debts = shown.reduce((s, i) => s - Math.min(0, i.now), 0);
  const toggleHref = (key: string) =>
    hrefFor(state, { hidden: state.hidden.includes(key) ? state.hidden.filter((k) => k !== key) : [...state.hidden, key] });
  const hiddenItems = items.filter((i) => state.hidden.includes(i.key));

  const cashAccounts = checking.filter((a) => !a.countsAsInvestment);
  const toPay = cards.reduce((s, c) => s + cardToPay(c), 0);
  // Each account's sparkline and change follow the chart's range.
  const from = rangeStart(range, today);
  const inRange = (points: BalancePoint[]) => (from ? points.filter((p) => p.date >= from) : points);
  const changeInRange = (points: BalancePoint[]) => changeSince(points, from ?? points[0]?.date ?? today);
  const selectedAccount = checking.find((a) => a.id === state.account);
  const selectedCard = cards.find((c) => c.id === state.card);
  const selectedId = (selectedAccount ?? selectedCard)?.id;
  const closed = { ...state, account: null, card: null };

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-11">
          <section aria-label="Patrimônio" className="card tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="t-section">Patrimônio</h2>
              <Segmented
                label="Período"
                className="ml-auto"
                items={RANGES.map((r) => ({
                  key: r,
                  label: RANGE_LABELS[r],
                  href: ranges.includes(r) ? hrefFor(state, { range: r }) : null,
                  selected: range === r,
                  off: "O histórico ainda não chega a esse período",
                }))}
              />
              <NetWorthSettings
                view={state.view}
                viewHrefs={{ net: hrefFor(state, { view: "net" }), split: hrefFor(state, { view: "split" }) }}
                items={items.map((i) => ({ key: i.key, name: i.name, color: i.color, now: i.now, shown: !state.hidden.includes(i.key), href: toggleHref(i.key) }))}
              />
            </div>
            <NetWorthCard data={series} view={state.view} now={{ assets, debts }} period={RANGE_PHRASES[range]} />
            {hiddenItems.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                Fora do patrimônio: {hiddenItems.map((i) => i.name).join(", ")} ·{" "}
                <Link href={hrefFor(state, { hidden: [] })} scroll={false} className="text-primary hover:underline">
                  incluir de volta
                </Link>
              </p>
            )}
          </section>

          <section aria-label="Contas" className="flat text-row tabular-nums">
            <h2 className="t-section flex items-baseline justify-between">
              Contas <span className="text-sm font-medium text-muted-foreground"><Money cents={cashAccounts.reduce((s, a) => s + (a.balance ?? 0), 0)} /></span>
            </h2>
            {cashAccounts.length === 0 ? (
              <EmptyState className="mt-2">Nenhuma conta corrente.</EmptyState>
            ) : (
              <ul className="mt-3">
                {cashAccounts.map((account) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    points={inRange(history.get(account.id) ?? [])}
                    change={changeInRange(history.get(account.id) ?? [])}
                    period={RANGE_PHRASES[range]}
                    excluded={state.hidden.includes(account.id)}
                    href={hrefFor(state, { account: state.account === account.id ? null : account.id, card: null })}
                    selected={state.account === account.id}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Cartões" className="flat text-row tabular-nums">
            <h2 className="t-section flex items-baseline justify-between">
              Cartões <span className="text-sm font-medium text-muted-foreground">a pagar <Money cents={toPay} /></span>
            </h2>
            {cards.length === 0 ? (
              <EmptyState className="mt-2">Nenhum cartão.</EmptyState>
            ) : (
              <ul className="mt-3">
                {cards.map((card) => (
                  <CardRows
                    key={card.id}
                    card={card}
                    today={today}
                    href={hrefFor(state, { card: state.card === card.id ? null : card.id, account: null, bill: null })}
                    selected={state.card === card.id}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        <DetailPanel
          title={selectedCard ? "Cartão de crédito" : "Conta"}
          actions={selectedId && <EditAccount id={selectedId} />}
          closeHref={hrefFor(closed)} hint="Clique numa conta para ver o saldo ao longo do tempo, ou num cartão para ver as faturas.">
          {selectedAccount ? (
            <AccountDetail account={selectedAccount} points={history.get(selectedAccount.id) ?? []} />
          ) : selectedCard ? (
            <CardDetail card={selectedCard} today={today} selected={state.bill} hrefOf={(bill) => hrefFor(state, { bill })} />
          ) : null}
        </DetailPanel>
      </div>
    </div>
  );
}

type ChartItem = { key: string; name: string; color: string; now: number; points: BalancePoint[] };

function RowLink({ href, selected, children }: { href: string; selected: boolean; children: ReactNode }) {
  return (
    <li>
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
      <span className="flex items-center gap-1.5">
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
      <span className={`text-right text-xs max-sm:hidden ${change === null ? "text-muted-foreground" : tone(change)}`} title={`Variação ${period}`}>
        {change === null ? "—" : signed(change)}
      </span>
      <span className="text-right font-semibold">{account.balance === null ? "—" : <Money cents={account.balance} />}</span>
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
        <span className="text-right font-semibold"><Money cents={card.openAmount} /></span>
      </RowLink>
      {card.unpaid.map((bill) => (
        <RowLink key={bill.id} href={href} selected={selected}>
          <NameCell name={card.name} color={card.color} sub={`fatura fechada · vence ${formatShortDate(bill.dueDate)}`} />
          <span className="max-sm:hidden" />
          <span className="text-right max-sm:hidden">
            <BillStatusBadge status="closed" overdue={bill.overdue} />
          </span>
          <span className={`text-right font-semibold ${bill.overdue ? "text-negative" : ""}`}><Money cents={bill.owed} /></span>
        </RowLink>
      ))}
    </>
  );
}

/** The panel's "⋯": Editar (name, color, card days), the Open Finance connection, Excluir. */
async function EditAccount({ id }: { id: string }) {
  const account = (await listAccounts()).find((a) => a.id === id);
  if (!account) return null;
  return <AccountActions type={account.type} account={account} />;
}

/** Read-only: whether the bank feeds the account; connecting and disconnecting are in the "⋯". */
async function OpenFinanceProp({ id }: { id: string }) {
  const account = (await listAccounts()).find((a) => a.id === id);
  if (!account) return null;
  const a = account.type === "credit" ? "o" : "a";
  return (
    <PanelProp label="Open Finance">
      <PropValue>
        {account.source === "pluggy"
          ? `Conectad${a}${account.providerUpdatedAt ? ` · banco lido ${formatDateTime(account.providerUpdatedAt)}` : ""}`
          : `Não conectad${a}`}
      </PropValue>
    </PanelProp>
  );
}

async function AccountDetail({ account, points }: { account: AccountOverview; points: BalancePoint[] }) {
  const recent = await listRecentTransactions(account.id);
  return (
    <div className="tabular-nums">
      <PanelTop
        name={account.name}
        dot={account.color}
        label="Saldo"
        figure={account.balance === null ? <span className="text-muted-foreground">—</span> : <PanelFigure cents={account.balance} />}
        note={account.balance === null ? "importada por arquivo" : account.balanceUpdatedAt && `atualizado ${formatDateTime(account.balanceUpdatedAt)}`}
      />
      <PanelSection>
        {points.length > 1 ? (
          <BalanceChart data={points} />
        ) : (
          <p className="text-caption text-muted-foreground">O gráfico do saldo aparece depois de duas sincronizações em dias diferentes.</p>
        )}
      </PanelSection>
      <PanelSection>
        <PanelProps>
          {account.balance !== null && (
            <PanelProp label="Conta como investimento">
              <InvestmentToggle accountId={account.id} value={account.countsAsInvestment} />
            </PanelProp>
          )}
          <PanelProp label="Instituição">
            <PropValue>{account.institution}</PropValue>
          </PanelProp>
          <OpenFinanceProp id={account.id} />
        </PanelProps>
      </PanelSection>
      <PanelSection
        title="Transações"
        aside={
          <Link href={`/transactions?account=${account.id}`} className="text-caption text-primary hover:underline">
            Ver todas ›
          </Link>
        }
      >
        <PanelTxRows rows={recent} empty="Nenhuma." />
      </PanelSection>
    </div>
  );
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthOf = (date: string) => MONTHS[Number(date.slice(5, 7)) - 1]!;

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

/** One bar of the card's chart: a closed bill, the open one or a forecast one. */
type BillBar = { key: string | null; kind: "closed" | "open" | "forecast"; due: string | null; amount: number };

/**
 * The card's bills as bars, oldest to newest: the last closed ones, the open one, then the forecast ones
 * (dashed). The selected bar is the bill on screen; clicking another switches the panel to it.
 */
function BillsChart({ bars, selected, hrefOf }: { bars: BillBar[]; selected: string | null; hrefOf: (bill: string | null) => string }) {
  const max = Math.max(1, ...bars.map((b) => b.amount));
  return (
    <div>
      <div className="flex h-24 items-end gap-1.5">
        {bars.map((b) => {
          const on = b.key === selected;
          const fill = b.kind === "forecast" ? "border border-dashed border-input" : on ? "bg-primary" : b.kind === "open" ? "bg-bar-muted" : "bg-bar-soft";
          return (
            <Link
              key={b.key ?? "open"}
              href={hrefOf(b.key)}
              scroll={false}
              aria-label={`Fatura de ${b.due ? monthOf(b.due) : "agora"}`}
              aria-current={on ? "true" : undefined}
              className="flex h-full flex-1 items-end rounded-[4px] hover:bg-sunken"
            >
              <span
                className={`w-full rounded-[4px] ${fill} ${on && b.kind === "forecast" ? "border-primary" : ""}`}
                style={{ height: `${Math.max(4, (b.amount / max) * 100)}%` }}
              />
            </Link>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {bars.map((b) => (
          <span key={b.key ?? "open"} className={`flex-1 text-center text-xs ${b.key === selected ? "text-foreground" : "text-muted-foreground"}`}>
            {b.due ? monthOf(b.due) : "atual"}
          </span>
        ))}
      </div>
    </div>
  );
}

const CLOSED_BARS = 4;

async function CardDetail({
  card,
  today,
  selected,
  hrefOf,
}: {
  card: CardOverview;
  today: IsoDate;
  selected: string | null;
  hrefOf: (bill: string | null) => string;
}) {
  const [forecast, bills] = await Promise.all([getCardForecast(card.id, addMonths(today, UPCOMING + 2)), listBills(card.id)]);
  const due = openBillDue(card, today);
  const upcoming = forecast?.slice(1, 1 + UPCOMING) ?? [];
  // listBills is newest first.
  const closed = bills.slice(0, CLOSED_BARS).reverse();
  const bars: BillBar[] = [
    ...closed.map((b) => ({ key: b.id, kind: "closed" as const, due: b.dueDate, amount: b.totalAmount })),
    { key: null, kind: "open", due, amount: card.openAmount },
    ...upcoming.map((f) => ({ key: `f:${f.cycle.due}`, kind: "forecast" as const, due: f.cycle.due, amount: f.total })),
  ];
  const current = bars.find((b) => b.key === selected) ?? bars.find((b) => b.kind === "open")!;
  const bill = current.kind === "closed" ? bills.find((b) => b.id === current.key)! : null;
  const ahead = current.kind === "forecast" ? upcoming.find((f) => `f:${f.cycle.due}` === current.key)! : null;
  const items = current.kind === "open" ? await listOpenBillItems(card.id) : bill ? await listBillItems(bill.id) : [];
  const month = current.due ? monthOf(current.due) : "agora";
  const state =
    current.kind === "open" ? "aberta" : current.kind === "forecast" ? "prevista" : bill!.status === "paid" ? "paga" : bill!.dueDate < today ? "vencida" : "fechada";

  return (
    <div className="tabular-nums">
      <PanelTop
        name={card.name}
        dot={card.color}
        label={`Fatura de ${month} · ${state}`}
        figure={<PanelFigure cents={current.amount} />}
        note={
          current.kind === "open"
            ? [card.expectedClose && `fecha ${formatShortDate(card.expectedClose)}`, due && `vence ${formatShortDate(due)}`].filter(Boolean).join(" · ")
            : current.due && `vence ${formatShortDate(current.due)}`
        }
      />

      <PanelSection>
        <BillsChart bars={bars} selected={current.key} hrefOf={hrefOf} />
        <PanelNote>
          {forecast === null
            ? "Defina os dias de fechamento e vencimento em Editar, no ⋯, para prever as próximas faturas."
            : card.balance !== null && (
                <>
                  Saldo devedor <Money cents={-card.balance} />, com as parcelas futuras.
                </>
              )}
        </PanelNote>
      </PanelSection>

      <PanelSection>
        <PanelProps>
          <OpenFinanceProp id={card.id} />
        </PanelProps>
      </PanelSection>

      {bill && (
        <PanelSection title="Pagamento">
          <BillPayments bill={bill} />
        </PanelSection>
      )}

      {ahead ? (
        <PanelSection title={`Fatura de ${month}`}>
          <p className="t-caption text-soft">
            Já comprometido: {partsNote(ahead.parts)}. Compras novas não entram.{" "}
            <Link href="/recurring" className="text-primary hover:underline">
              Parcelas ›
            </Link>
          </p>
        </PanelSection>
      ) : (
        <PanelSection
          title={`Fatura de ${month}`}
          count={items.length}
          aside={
            <Link
              href={`/transactions?account=${card.id}&bill=${bill ? bill.id : OPEN_BILL}`}
              className="text-caption text-primary hover:underline"
            >
              Ver todas ›
            </Link>
          }
        >
          <PanelTxRows
            rows={items.slice(0, OPEN_ITEMS).map((t) => ({
              ...t,
              amount: -t.amount,
              detail:
                [t.installmentNumber && t.installmentTotal && `${t.installmentNumber}/${t.installmentTotal}`, t.isPending && "pendente"]
                  .filter(Boolean)
                  .join(" · ") || undefined,
            }))}
            empty="Nenhuma compra ainda."
          />
          {items.length > OPEN_ITEMS && <p className="pt-1 text-xs text-muted-foreground">e mais {items.length - OPEN_ITEMS}</p>}
        </PanelSection>
      )}
    </div>
  );
}
