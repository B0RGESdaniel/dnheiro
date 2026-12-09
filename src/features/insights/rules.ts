import { addDays, formatYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";

/**
 * Automatic insights: deterministic rules that only speak when they add what the card doesn't
 * show. What is known (realized income, recurring items, installments, bills) comes before what
 * is estimated; a sentence that rests on an estimate says so. A one-off purchase is never read as
 * a change of habit. When nothing qualifies, the card has none.
 */

export type InsightSection = "result" | "spending" | "composition" | "savings" | "balance" | "committed" | "plan" | "goals";
export type InsightSeverity = "alert" | "warn" | "good" | "info";
/** Text, with amounts kept apart so the page renders them through `<Money>` (privacy mode). */
export type InsightPart = string | { cents: number };
export type Insight = { section: InsightSection; severity: InsightSeverity; parts: InsightPart[] };

/** Below it the scenario's balance reads as attention; below zero, as an alert. */
export const LOW_BALANCE = 100_000;
/** No sentence over less than R$ 100 (per month, where the rule reads months). */
export const MIN_CENTS = 10_000;
export const PER_SECTION = 2;

const ORDER: Record<InsightSeverity, number> = { alert: 0, warn: 1, good: 2, info: 3 };

/** At most two per section, the most serious first. */
export function pick(insights: readonly Insight[], section: InsightSection): Insight[] {
  return insights
    .filter((i) => i.section === section)
    .sort((a, b) => ORDER[a.severity] - ORDER[b.severity])
    .slice(0, PER_SECTION);
}

const pct = (v: number) => `${Math.round(v)}%`;
const monthName = (m: YearMonth) => formatYearMonth(m).split(" ")[0]!;
const shortMonth = (m: YearMonth) => monthName(m).slice(0, 3);
/** An estimated day reads as part of its month: "no início de janeiro", "em meados de", "no fim de". */
const roughly = (d: IsoDate) => {
  const day = Number(d.slice(8, 10));
  return `${day <= 10 ? "no início" : day <= 20 ? "em meados" : "no fim"} de ${monthName(d.slice(0, 7))}`;
};
const money = (cents: number): InsightPart => ({ cents: Math.round(cents) });

// ── Resultado ────────────────────────────────────────────────────────────────

type Totals = { income: number; spent: number };

/**
 * Income and spending moving the same way, one making up for (or not keeping up with) the other:
 * the crossing the card's figures don't spell out. Silent when only one of them moved (its own
 * card says it) or when both hurt or both helped (the result's change already says it).
 */
export function resultInsights(now: Totals, before: Totals | null): Insight[] {
  if (!before) return [];
  const income = now.income - before.income;
  const spent = now.spent - before.spent;
  const result = income - spent;
  if (Math.abs(income) < MIN_CENTS || Math.abs(spent) < MIN_CENTS || Math.abs(result) < 3 * MIN_CENTS) return [];
  if (Math.sign(income) !== Math.sign(spent)) return [];
  const better = result > 0;
  const tail: InsightPart[] = [`: o resultado ficou `, money(Math.abs(result)), better ? " melhor." : " pior."];
  const parts: InsightPart[] =
    income < 0
      ? better
        ? ["A renda caiu ", money(-income), ", mas o gasto caiu mais (", money(-spent), ")", ...tail]
        : ["O gasto caiu ", money(-spent), ", mas não compensou a queda de ", money(-income), " na renda", ...tail]
      : better
        ? ["A renda subiu ", money(income), " e o gasto só ", money(spent), ...tail]
        : ["A renda subiu ", money(income), ", mas o gasto subiu mais (", money(spent), ")", ...tail];
  return [{ section: "result", severity: better ? "good" : "warn", parts }];
}

// ── Gasto ────────────────────────────────────────────────────────────────────

export type SpendingDetail = { month: YearMonth; categoryId: string | null; key: string; label: string; spent: number };

export type SpendingRulesInput = {
  /** The window's months and the compared window's, of equal length. */
  months: readonly YearMonth[];
  before: readonly YearMonth[];
  /** Spending by month, category and merchant over both windows. */
  detail: readonly SpendingDetail[];
  categoryName: (id: string) => string;
  excluded: ReadonlySet<string>;
};

type CategoryMove = {
  id: string;
  now: number;
  before: number;
  change: number;
  byMonth: Map<YearMonth, number>;
  keys: Map<string, { label: string; byMonth: Map<YearMonth, number> }>;
};

/**
 * The category that moved most each way against the compared period, read as one of two things:
 * a one-off (a merchant seen in a single month explains most of it) or a habit (the category sat
 * on the same side in at least two of the window's months). Anything else is noise and stays out.
 */
export function spendingInsights(input: SpendingRulesInput): Insight[] {
  const { months, before } = input;
  if (before.length === 0 || before.length !== months.length) return [];
  const n = months.length;
  const inNow = new Set(months);
  const inBefore = new Set(before);
  const all = [...before, ...months];
  const year = months.at(-1)!.slice(0, 4);
  const monthLabel = (m: YearMonth) => (m.slice(0, 4) === year ? shortMonth(m) : `${shortMonth(m)}/${m.slice(2, 4)}`);

  const cats = new Map<string, CategoryMove>();
  for (const r of input.detail) {
    if (!r.categoryId || input.excluded.has(r.categoryId)) continue;
    const side = inNow.has(r.month) ? "now" : inBefore.has(r.month) ? "before" : null;
    if (!side) continue;
    const c = cats.get(r.categoryId) ?? { id: r.categoryId, now: 0, before: 0, change: 0, byMonth: new Map(), keys: new Map() };
    c[side] += r.spent;
    c.byMonth.set(r.month, (c.byMonth.get(r.month) ?? 0) + r.spent);
    const k = c.keys.get(r.key) ?? { label: r.label, byMonth: new Map() };
    k.byMonth.set(r.month, (k.byMonth.get(r.month) ?? 0) + r.spent);
    c.keys.set(r.key, k);
    cats.set(r.categoryId, c);
  }
  const moves = [...cats.values()].map((c) => ({ ...c, change: c.now - c.before }));
  // R$ 100 a month and 15% of what it was (a rise from nothing counts).
  const notable = (m: CategoryMove, dir: 1 | -1) => (dir * m.change) / n >= MIN_CENTS && (m.before <= 0 ? dir > 0 : (dir * m.change) / m.before >= 0.15);

  const read = (m: CategoryMove, dir: 1 | -1): Insight | null => {
    const name = input.categoryName(m.id);
    const side = dir > 0 ? inNow : inBefore;
    // A merchant seen in only one month of both windows, on the side that explains the move.
    const oneOff = [...m.keys.values()]
      .map((k) => ({ ...k, seen: all.filter((mo) => (k.byMonth.get(mo) ?? 0) > 0) }))
      .filter((k) => k.seen.length === 1 && side.has(k.seen[0]!))
      .map((k) => ({ label: k.label, month: k.seen[0]!, amount: k.byMonth.get(k.seen[0]!)! }))
      .sort((a, b) => b.amount - a.amount)[0];
    if (oneOff && oneOff.amount >= 0.6 * dir * m.change) {
      const rest = Math.abs(dir * m.change - oneOff.amount) / n < MIN_CENTS;
      return {
        section: "spending",
        severity: "info",
        parts:
          dir > 0
            ? [`O aumento em ${name} vem de um gasto pontual: ${oneOff.label} (`, money(oneOff.amount), `, só em ${monthLabel(oneOff.month)}).`, ...(rest ? [" Sem ele, a categoria ficou estável."] : [])]
            : [`A queda em ${name} é porque ${oneOff.label} (`, money(oneOff.amount), `, em ${monthLabel(oneOff.month)}) não se repetiu.`],
      };
    }
    if (n < 2) return null;
    const average = m.before / n;
    const steady = months.filter((mo) => dir * ((m.byMonth.get(mo) ?? 0) - average) > 0).length;
    if (steady < 2) return null;
    // The merchant behind most of it.
    const top = [...m.keys.values()]
      .map((k) => ({ label: k.label, change: months.reduce((s, mo) => s + (k.byMonth.get(mo) ?? 0), 0) - before.reduce((s, mo) => s + (k.byMonth.get(mo) ?? 0), 0) }))
      .sort((a, b) => dir * (b.change - a.change))[0];
    const by = top && dir * top.change >= (dir * m.change) / 2 ? `, principalmente ${top.label}` : "";
    return {
      section: "spending",
      severity: dir > 0 ? "warn" : "good",
      parts: [
        `${name} ${dir > 0 ? "subiu" : "caiu"} `,
        money(Math.abs(m.change) / n),
        ` por mês${m.before > 0 ? ` (${pct((Math.abs(m.change) / m.before) * 100)})` : ""} e ficou ${dir > 0 ? "acima" : "abaixo"} em ${steady} de ${n} meses${by}.`,
      ],
    };
  };

  const riser = moves.filter((m) => notable(m, 1)).sort((a, b) => b.change - a.change)[0];
  const faller = moves.filter((m) => notable(m, -1)).sort((a, b) => a.change - b.change)[0];
  return [riser && read(riser, 1), faller && read(faller, -1)].filter((i): i is Insight => !!i);
}

// ── Composição ───────────────────────────────────────────────────────────────

type Fixed = { recurring: number; installments: number };

/**
 * The fixed cost (recurring + installments: known, not estimated) per month against the compared
 * period, and what it weighs on the period's income.
 */
export function compositionInsights(input: { months: number; now: Fixed & { income: number }; before: Fixed | null }): Insight[] {
  const { months, now, before } = input;
  if (!before) return [];
  const was = (before.recurring + before.installments) / months;
  const is = (now.recurring + now.installments) / months;
  const change = is - was;
  if (Math.abs(change) < MIN_CENTS || (was > 0 && Math.abs(change) / was < 0.1)) return [];
  const installments = (now.installments - before.installments) / months;
  const recurring = (now.recurring - before.recurring) / months;
  const driver = Math.abs(installments) >= 0.7 * Math.abs(change) ? ", pelas parcelas" : Math.abs(recurring) >= 0.7 * Math.abs(change) ? ", pelos recorrentes" : "";
  const share = now.income > 0 ? `; no período, ${pct(((now.recurring + now.installments) / now.income) * 100)} da renda` : "";
  return [
    {
      section: "composition",
      severity: change > 0 ? "warn" : "good",
      parts: ["Recorrentes e parcelas passaram de ", money(was), " para ", money(is), ` por mês${driver}${share}.`],
    },
  ];
}

// ── Taxa de poupança ─────────────────────────────────────────────────────────

/**
 * What was left over against what actually went into investments. Only over three months or more:
 * the result mixes cash income with accrual spending, and a shorter window can be off by a bill.
 */
export function savingsInsights(input: { months: number; result: number; invested: number }): Insight[] {
  const { months, result, invested } = input;
  if (months < 3 || result <= 0) return [];
  const gap = result - invested;
  if (Math.abs(gap) < 5 * MIN_CENTS) return [];
  if (gap > 0) {
    return [
      {
        section: "savings",
        severity: "info",
        parts:
          invested > 0
            ? ["Sobraram ", money(result), " no período e ", money(invested), " foram para investimentos: ", money(gap), " não foi aplicado."]
            : ["Sobraram ", money(result), " no período, mas nada foi para investimentos."],
      },
    ];
  }
  return [{ section: "savings", severity: "info", parts: ["Você aplicou ", money(-gap), " a mais do que sobrou no período: o excedente veio de saldo anterior."] }];
}

// ── Saldo ────────────────────────────────────────────────────────────────────

export type BalanceRulesInput = {
  income: { day: number } | null;
  /** The scenario's daily balance, from today. */
  points: readonly { date: IsoDate; balance: number }[];
  /** Known cash events with what they are ("Fatura Nubank", a recurring item). */
  known: readonly { date: IsoDate; amount: number; label: string }[];
  /** Less variable spending per month that keeps it above zero; null when even none wouldn't. */
  cut: number | null;
  /** The lowest point with no variable spending at all. */
  fixedLow: number;
  /** What the goals ask a month: it leaves checking in the scenario, not in Renda e gasto. */
  goals: number;
};

/**
 * The first day the scenario goes below zero, and whether that rests on the variable-spending
 * estimate (then how much less a month avoids it) or happens with the known commitments alone.
 * Above zero, only a thin lowest point speaks.
 */
export function balanceInsights(input: BalanceRulesInput): Insight[] {
  if (!input.income || input.points.length === 0) return [];
  const day = input.income.day;
  const why = (date: IsoDate): InsightPart[] => {
    // The biggest known outflow in the week up to it.
    const cause = input.known.filter((e) => e.amount <= -MIN_CENTS && e.date <= date && e.date > addDays(date, -7)).sort((a, b) => a.amount - b.amount)[0];
    return [
      ...(cause ? [`, com ${cause.label} (`, money(-cause.amount), `) no dia ${Number(cause.date.slice(8, 10))}`] : []),
      ...(Number(date.slice(8, 10)) < day ? [`, antes da renda do dia ${day}`] : []),
    ];
  };

  // Why the balance can fall while income beats spending in Renda e gasto.
  const goals: InsightPart[] = input.goals >= MIN_CENTS ? [" O cenário também tira ", money(input.goals), "/mês de aportes das metas, que Renda e gasto não mostra."] : [];

  const negative = input.points.find((p) => p.balance < 0);
  if (negative) {
    if (input.cut === null) {
      return [
        {
          section: "balance",
          severity: "alert",
          parts: [
            `O saldo pode ficar negativo ${roughly(negative.date)}`,
            ...why(negative.date),
            ". Não depende do gasto variável: só renda, compromissos e aportes das metas já levam a ",
            money(-input.fixedLow),
            " negativos.",
          ],
        },
      ];
    }
    return [
      {
        section: "balance",
        severity: "warn",
        parts: [
          `Se o gasto variável seguir a média, o saldo fica negativo ${roughly(negative.date)}`,
          ...why(negative.date),
          ". Cerca de ",
          money(input.cut),
          " a menos por mês nele evita isso.",
          ...goals,
        ],
      },
    ];
  }
  const low = input.points.reduce((a, b) => (b.balance < a.balance ? b : a));
  if (low.balance < LOW_BALANCE) {
    return [{ section: "balance", severity: "warn", parts: [`O ponto mais baixo fica ${roughly(low.date)}, com `, money(low.balance), ...why(low.date), ".", ...goals] }];
  }
  return [];
}

// ── Renda comprometida ───────────────────────────────────────────────────────

export type Freed = { month: YearMonth; amount: number; names: string[] };

/** What the installments ending after `from` and up to `to` free per month. */
const freedBetween = (freed: readonly Freed[], from: YearMonth, to: YearMonth) =>
  freed.filter((f) => f.month > from && f.month <= to).reduce((sum, f) => sum + f.amount, 0);

/**
 * When the commitments take half the estimated income or more: when an installment's end brings
 * it down, or that none does within the horizon. Below half, the card's figure is enough.
 */
export function committedInsights(input: { income: number | null; commitments: readonly { month: YearMonth; total: number }[]; freed: readonly Freed[] }): Insight[] {
  const { income, commitments } = input;
  const first = commitments[0];
  if (!income || income <= 0 || !first) return [];
  const share = first.total / income;
  if (share < 0.5) return [];
  const lead = share >= 1 ? "Os compromissos já passam da renda estimada" : "Mais da metade da renda estimada já sai em recorrentes e parcelas";
  const relief = commitments.find((c) => c.month > first.month && c.total / income <= share - 0.05 && input.freed.some((f) => f.month > first.month && f.month <= c.month));
  const parts: InsightPart[] = relief
    ? [
        `${lead}; cai para ${pct((relief.total / income) * 100)} em ${monthName(relief.month)} com o fim de parcelas que liberam `,
        money(freedBetween(input.freed, first.month, relief.month)),
        "/mês.",
      ]
    : [`${lead}, e nenhuma parcela termina até ${monthName(commitments.at(-1)!.month)}.`];
  return [{ section: "committed", severity: share >= 1 ? "alert" : "warn", parts }];
}

// ── Planejamento ─────────────────────────────────────────────────────────────

export type PlanRulesInput = {
  month: YearMonth;
  /** income − planned − goals. */
  left: number;
  /** The same month with the usual spending: capacity − what the goals ask (Viabilidade das metas). */
  usualLeft: number;
  /** The closed months the usual spending comes from. */
  basis: readonly YearMonth[];
  /** Per category, the plan against the usual (median variable + commitments). */
  gaps: readonly { name: string; budgeted: boolean; planned: number; usual: number; steady: boolean }[];
};

/** "set–out", or "out" for a single month. */
const span = (months: readonly YearMonth[]) => (months.length === 1 ? shortMonth(months[0]!) : `${shortMonth(months[0]!)}–${shortMonth(months.at(-1)!)}`);

/**
 * The plan against what usually happens: how the month really closes (the same scenario as
 * Viabilidade das metas, so both say the same), and the categories that miss the plan the same way
 * month after month (per category the median, so one odd month doesn't move it).
 */
export function planInsights(input: PlanRulesInput): Insight[] {
  if (input.basis.length === 0) return [];
  const out: Insight[] = [];
  const real = input.usualLeft;
  if (Math.abs(input.left - real) >= MIN_CENTS) {
    const state = (v: number) => (v < 0 ? "falta de " : "sobra de ");
    out.push({
      section: "plan",
      severity: real < 0 ? (input.left >= 0 ? "alert" : "warn") : real < input.left ? "warn" : "good",
      parts: [
        `Pelo que você costuma gastar (${span(input.basis)}), ${monthName(input.month)} fecha com ${state(real)}`,
        money(Math.abs(real)),
        `, não ${state(input.left)}`,
        money(Math.abs(input.left)),
        " como no plano.",
      ],
    });
  }
  const far = input.gaps
    .filter((g) => g.steady && Math.abs(g.usual - g.planned) >= MIN_CENTS)
    .sort((a, b) => Math.abs(b.usual - b.planned) - Math.abs(a.usual - a.planned))
    .slice(0, 3);
  if (far.length > 0) {
    const item = (g: (typeof far)[number]): InsightPart[] => {
      const d = g.usual - g.planned;
      if (d < 0) return [`${g.name} deixa `, money(-d), " sobrando"];
      return g.budgeted ? [`${g.name} passa `, money(d), " do orçado"] : [`${g.name} gasta `, money(d), " sem orçamento"];
    };
    const items = far.map(item);
    out.push({
      section: "plan",
      severity: "info",
      parts: ["Todo mês: ", ...items.flatMap((it, i) => [...(i === 0 ? [] : [i === items.length - 1 ? " e " : ", "]), ...it]), "."],
    });
  }
  return out;
}

// ── Metas ────────────────────────────────────────────────────────────────────

/**
 * When the capacity to save starts or stops covering what the goals ask within the horizon, and
 * what changes it (an installment's end). The card already says how the next month stands.
 */
export function goalsInsights(input: { rows: readonly { month: YearMonth; capacity: number; need: number }[]; freed: readonly Freed[] }): Insight[] {
  const [first, ...rest] = input.rows;
  if (!first || input.rows.every((r) => r.need <= 0)) return [];
  if (first.capacity < first.need) {
    const covers = rest.find((r) => r.capacity >= r.need);
    if (!covers) return [];
    const freed = freedBetween(input.freed, first.month, covers.month);
    return [
      {
        section: "goals",
        severity: "good",
        parts:
          freed > 0
            ? ["Com o fim de parcelas, que liberam ", money(freed), `/mês, a capacidade de guardar passa a cobrir os aportes das metas a partir de ${monthName(covers.month)}.`]
            : [`A partir de ${monthName(covers.month)} a capacidade de guardar passa a cobrir os aportes das metas.`],
      },
    ];
  }
  const stops = rest.find((r) => r.need - r.capacity >= MIN_CENTS);
  if (!stops) return [];
  return [{ section: "goals", severity: "warn", parts: [`Em ${monthName(stops.month)} a capacidade de guardar deixa de cobrir os aportes das metas: faltam `, money(stops.need - stops.capacity), "."] }];
}
