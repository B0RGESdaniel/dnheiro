import { addDays, formatYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";

/**
 * Automatic insights: deterministic rules that only speak when they add what the card doesn't
 * show, measured against the user's own history, with a consequence or an action in numbers.
 * When nothing qualifies, the card has none.
 */

export type InsightSection = "spending" | "plan" | "balance";
export type InsightSeverity = "alert" | "warn" | "good" | "info";
/** Text, with amounts kept apart so the page renders them through `<Money>` (privacy mode). */
export type InsightPart = string | { cents: number };
export type Insight = { section: InsightSection; severity: InsightSeverity; parts: InsightPart[] };

/** Below it the scenario's balance reads as attention; below zero, as an alert. */
export const LOW_BALANCE = 100_000;
/** No sentence over less than R$ 100. */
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
const dayLabel = (d: IsoDate) => `${Number(d.slice(8, 10))} de ${shortMonth(d.slice(0, 7))}`;
/** "set–out", or "out" for a single month. */
const span = (months: readonly YearMonth[]) => (months.length === 1 ? shortMonth(months[0]!) : `${shortMonth(months[0]!)}–${shortMonth(months.at(-1)!)}`);

/** "a, b e c" */
function joined(items: InsightPart[][]): InsightPart[] {
  return items.flatMap((item, i) => [...(i === 0 ? [] : [i === items.length - 1 ? " e " : ", "]), ...item]);
}

// ── Gasto ────────────────────────────────────────────────────────────────────

export type SpendingDetail = { month: YearMonth; categoryId: string | null; key: string; label: string; spent: number };

export type SpendingRulesInput = {
  /** The month read: the window's last. */
  month: YearMonth;
  /** The categorized months right before it, the user's own baseline. */
  baseline: readonly YearMonth[];
  /** Spending by month, category and merchant over the baseline and the month. */
  detail: readonly SpendingDetail[];
  categoryName: (id: string) => string;
  excluded: ReadonlySet<string>;
};

/** A category's change worth naming: R$ 100 and 20% over its own average (or new). */
const notable = (change: number, average: number) => change >= MIN_CENTS && (average <= 0 || change / average >= 0.2);

/**
 * The month against the user's own average of the months before it: how far the total moved, which
 * category explains it and, inside it, which merchant. Also a category that keeps rising.
 */
export function spendingInsights(input: SpendingRulesInput): Insight[] {
  const { month, baseline } = input;
  if (baseline.length < 2) return [];
  const n = baseline.length;
  const inBase = new Set(baseline);
  const rows = input.detail.filter((r) => (r.month === month || inBase.has(r.month)) && !(r.categoryId && input.excluded.has(r.categoryId)));

  let now = 0;
  let base = 0;
  const byCategory = new Map<string, Map<YearMonth, number>>();
  for (const r of rows) {
    if (r.month === month) now += r.spent;
    else base += r.spent;
    if (!r.categoryId) continue;
    const months = byCategory.get(r.categoryId) ?? new Map<YearMonth, number>();
    months.set(r.month, (months.get(r.month) ?? 0) + r.spent);
    byCategory.set(r.categoryId, months);
  }
  const average = base / n;
  const change = now - average;
  const moves = [...byCategory].map(([id, months]) => {
    const avg = baseline.reduce((sum, m) => sum + (months.get(m) ?? 0), 0) / n;
    return { id, average: avg, change: (months.get(month) ?? 0) - avg, months };
  });
  const riser = moves.filter((m) => notable(m.change, m.average)).sort((a, b) => b.change - a.change)[0];
  const faller = moves.filter((m) => notable(-m.change, m.average)).sort((a, b) => a.change - b.change)[0];

  // The merchant behind the rise, when it explains at least half of it.
  const merchant = (rise: { id: string; change: number }): InsightPart[] => {
    const byKey = new Map<string, { label: string; change: number }>();
    for (const r of rows) {
      if (r.categoryId !== rise.id) continue;
      const k = byKey.get(r.key) ?? { label: r.label, change: 0 };
      k.change += r.month === month ? r.spent : -r.spent / n;
      byKey.set(r.key, k);
    }
    const top = [...byKey.values()].sort((a, b) => b.change - a.change)[0];
    return top && top.change >= MIN_CENTS && top.change >= rise.change / 2 ? [", principalmente ", `${top.label} (`, { cents: Math.round(top.change) }, " a mais)"] : [];
  };

  const out: Insight[] = [];
  const name = input.categoryName;
  const lead = `Em ${shortMonth(month)} você gastou `;
  const against = ` que sua média de ${span(baseline)}.`;
  if (change >= MIN_CENTS && change / average >= 0.1) {
    out.push({
      section: "spending",
      severity: "warn",
      parts: [
        lead,
        { cents: Math.round(change) },
        ` a mais${against}`,
        ...(riser
          ? riser.change >= change
            ? [` Só ${name(riser.id)} subiu `, { cents: Math.round(riser.change) }, ...merchant(riser), "."]
            : [` ${name(riser.id)} responde por ${pct((riser.change / change) * 100)} disso`, ...merchant(riser), "."]
          : []),
      ],
    });
  } else if (-change >= MIN_CENTS && -change / average >= 0.1) {
    out.push({
      section: "spending",
      severity: "good",
      parts: [lead, { cents: Math.round(-change) }, ` a menos${against}`, ...(faller ? [` A maior queda foi em ${name(faller.id)} (`, { cents: Math.round(-faller.change) }, ")."] : [])],
    });
  } else if (riser) {
    out.push({
      section: "spending",
      severity: "info",
      parts: [
        `O total de ${shortMonth(month)} ficou na média, mas ${name(riser.id)} subiu `,
        { cents: Math.round(riser.change) },
        ` (${riser.average > 0 ? pct((riser.change / riser.average) * 100) : "novo"})`,
        ...merchant(riser),
        ".",
      ],
    });
  }

  // A category rising every month, from the first baseline month to the month read.
  const sequence = [...baseline, month];
  const climbing = moves
    .map((m) => ({ id: m.id, values: sequence.map((s) => m.months.get(s) ?? 0) }))
    .map((m) => ({ ...m, first: m.values[0]!, last: m.values.at(-1)! }))
    .filter((m) => m.first > 0 && m.values.every((v, i) => i === 0 || v > m.values[i - 1]!) && m.last - m.first >= MIN_CENTS && m.last >= m.first * 1.2)
    .sort((a, b) => b.last - b.first - (a.last - a.first))[0];
  if (climbing) {
    out.push({
      section: "spending",
      severity: "warn",
      parts: [`${name(climbing.id)} sobe há ${sequence.length - 1} meses seguidos: de `, { cents: climbing.first }, ` em ${shortMonth(sequence[0]!)} para `, { cents: climbing.last }, ` em ${shortMonth(month)}.`],
    });
  }
  return out;
}

// ── Planejamento ─────────────────────────────────────────────────────────────

export type PlanRulesInput = {
  month: YearMonth;
  /** income − planned − goals. */
  left: number;
  /** The closed months the usual spending comes from. */
  basis: readonly YearMonth[];
  /** Per category, the plan against the usual (variable average + commitments). */
  gaps: readonly { name: string; budgeted: boolean; planned: number; usual: number }[];
};

/**
 * The plan against what usually happens: how the month really closes if spending follows the
 * recent months, and the categories where the plan is furthest from it.
 */
export function planInsights(input: PlanRulesInput): Insight[] {
  if (input.basis.length === 0) return [];
  const out: Insight[] = [];
  const total = input.gaps.reduce((sum, g) => sum + g.usual - g.planned, 0);
  const real = input.left - total;
  if (Math.abs(total) >= MIN_CENTS) {
    const state = (v: number) => (v < 0 ? "falta de " : "sobra de ");
    out.push({
      section: "plan",
      severity: real < 0 ? (input.left >= 0 ? "alert" : "warn") : total > 0 ? "warn" : "good",
      parts: [
        `Pelo que você costuma gastar (${span(input.basis)}), ${monthName(input.month)} fecha com ${state(real)}`,
        { cents: Math.abs(real) },
        `, não ${state(input.left)}`,
        { cents: Math.abs(input.left) },
        " como no plano.",
      ],
    });
  }
  const far = input.gaps
    .filter((g) => Math.abs(g.usual - g.planned) >= MIN_CENTS)
    .sort((a, b) => Math.abs(b.usual - b.planned) - Math.abs(a.usual - a.planned))
    .slice(0, 3);
  if (far.length > 0) {
    const item = (g: (typeof far)[number]): InsightPart[] => {
      const d = g.usual - g.planned;
      if (d < 0) return [`${g.name} deixa `, { cents: -d }, " sobrando"];
      return g.budgeted ? [`${g.name} passa `, { cents: d }, " do orçado"] : [`${g.name} gasta `, { cents: d }, " sem orçamento"];
    };
    out.push({ section: "plan", severity: "info", parts: ["Por mês, em média: ", ...joined(far.map(item)), "."] });
  }
  return out;
}

// ── Saldo ────────────────────────────────────────────────────────────────────

export type BalanceRulesInput = {
  income: { day: number } | null;
  /** The scenario's daily balance, from today. */
  points: readonly { date: IsoDate; balance: number }[];
  /** Each month's lowest point, from the current one. */
  lows: readonly { month: YearMonth; balance: number }[];
  /** Known cash events with what they are ("Fatura Nubank", a recurring item). */
  known: readonly { date: IsoDate; amount: number; label: string }[];
};

/**
 * The scenario's lowest point with what causes it and what it means: how much is missing, or how
 * much could be invested today without going below the floor. And the pace the lows move at.
 */
export function balanceInsights(input: BalanceRulesInput): Insight[] {
  if (!input.income || input.points.length === 0) return [];
  const out: Insight[] = [];
  const low = input.points.reduce((a, b) => (b.balance < a.balance ? b : a));
  // The biggest known outflow in the week up to it.
  const cause = input.known.filter((e) => e.amount <= -MIN_CENTS && e.date <= low.date && e.date > addDays(low.date, -7)).sort((a, b) => a.amount - b.amount)[0];
  const why: InsightPart[] = [
    ...(cause ? [`, com ${cause.label} (`, { cents: -cause.amount }, `) no dia ${Number(cause.date.slice(8, 10))}`] : []),
    ...(Number(low.date.slice(8, 10)) < input.income.day ? [`, antes da renda do dia ${input.income.day}`] : []),
  ];

  if (low.balance < 0) {
    out.push({
      section: "balance",
      severity: "alert",
      parts: [`Em ${dayLabel(low.date)} o saldo pode ficar `, { cents: -low.balance }, " negativo", ...why, ". Para não faltar, seriam ", { cents: -low.balance }, " a mais na conta até lá."],
    });
  } else if (low.balance < LOW_BALANCE) {
    out.push({ section: "balance", severity: "warn", parts: [`O ponto mais baixo é ${dayLabel(low.date)}, com `, { cents: low.balance }, ...why, "."] });
  } else if (low.balance - LOW_BALANCE >= MIN_CENTS) {
    out.push({
      section: "balance",
      severity: "good",
      parts: [`Mesmo no ponto mais baixo (${dayLabel(low.date)}) sobra folga: dá para aplicar até `, { cents: low.balance - LOW_BALANCE }, " hoje sem o saldo do cenário cair abaixo de ", { cents: LOW_BALANCE }, "."],
    });
  }

  // The pace of the monthly lows, over the whole months ahead.
  const lows = input.lows.slice(1);
  if (lows.length >= 3) {
    const pace = Math.round((lows.at(-1)!.balance - lows[0]!.balance) / (lows.length - 1));
    if (Math.abs(pace) >= MIN_CENTS) {
      out.push({
        section: "balance",
        severity: pace < 0 ? "warn" : "info",
        parts: [
          `O mínimo de cada mês ${pace < 0 ? "cai" : "sobe"} cerca de `,
          { cents: Math.abs(pace) },
          ` por mês de ${shortMonth(lows[0]!.month)} a ${shortMonth(lows.at(-1)!.month)}${pace < 0 ? ": no cenário sai mais do que entra" : ""}.`,
        ],
      });
    }
  }
  return out;
}
