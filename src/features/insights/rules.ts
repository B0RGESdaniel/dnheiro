import { formatYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";
import { delta, summarize, UNCATEGORIZED, type MonthFacts } from "./history";

/**
 * Automatic insights: deterministic rules over the numbers already on the page, each with a
 * relevance threshold and a minimum of data. Nothing here is stored or guessed beyond the
 * estimates Projeções already labels.
 */

export type InsightSection = "result" | "spending" | "income" | "savings" | "composition" | "balance" | "monthly" | "commitments" | "plan" | "goals";
export type InsightSeverity = "alert" | "warn" | "good" | "info";
/** Text, with amounts kept apart so the page renders them through `<Money>` (privacy mode). */
export type InsightPart = string | { cents: number };
export type Insight = { section: InsightSection; severity: InsightSeverity; parts: InsightPart[] };

/** A change worth a sentence: at least 15% and R$ 100. */
export const MIN_CHANGE_PCT = 15;
export const MIN_CHANGE_CENTS = 10_000;
/** Group trends need this many categorized months across the two windows. */
export const MIN_CATEGORIZED_MONTHS = 3;
/** Below it the scenario's balance reads as attention; below zero, as an alert. */
export const LOW_BALANCE = 100_000;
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
const relevant = (amount: number, pctChange: number | null) => Math.abs(amount) >= MIN_CHANGE_CENTS && pctChange !== null && Math.abs(pctChange) >= MIN_CHANGE_PCT;

export type HistoryRulesInput = {
  facts: readonly MonthFacts[];
  before: readonly MonthFacts[] | null;
  /** Both windows after categorization started: group changes are meaningful. */
  categorized: boolean;
  groupName: (key: string) => string;
  /** Read after "que" or "era": "nos 3 meses anteriores". */
  against: string;
};

export function historyInsights(input: HistoryRulesInput): Insight[] {
  const { facts, before } = input;
  const out: Insight[] = [];
  const now = summarize(facts);
  const prev = before ? summarize(before) : null;

  // Result: a streak of months with money left, or the last months short.
  const streak = (positive: boolean) => {
    let n = 0;
    for (let i = facts.length - 1; i >= 0 && facts[i]!.income - facts[i]!.spent > 0 === positive; i--) n++;
    return n;
  };
  const up = streak(true);
  const down = streak(false);
  if (up >= 3) out.push({ section: "result", severity: "good", parts: [`${up} meses seguidos com sobra.`] });
  if (down >= 2) out.push({ section: "result", severity: "alert", parts: [`Faltou dinheiro nos últimos ${down} meses.`] });

  // Spending: the group that moved the most, when both windows are categorized.
  if (prev && input.categorized && facts.length + (before?.length ?? 0) >= MIN_CATEGORIZED_MONTHS) {
    const keys = new Set([...now.byGroup.keys(), ...prev.byGroup.keys()]);
    keys.delete(UNCATEGORIZED);
    const moves = [...keys]
      .map((key) => ({ key, change: delta(now.byGroup.get(key) ?? 0, prev.byGroup.get(key) ?? 0) }))
      .filter((m) => relevant(m.change.amount, m.change.pct));
    const rise = moves.filter((m) => m.change.amount > 0).sort((a, b) => b.change.amount - a.change.amount)[0];
    const fall = moves.filter((m) => m.change.amount < 0).sort((a, b) => a.change.amount - b.change.amount)[0];
    for (const m of [rise, fall]) {
      if (!m) continue;
      const rising = m.change.amount > 0;
      out.push({
        section: "spending",
        severity: rising ? "warn" : "good",
        parts: [`${input.groupName(m.key)}: `, { cents: Math.abs(m.change.amount) }, ` ${rising ? "a mais" : "a menos"} (${pct(Math.abs(m.change.pct!))}) que ${input.against}.`],
      });
    }
  }

  // Income: how much it varies month to month (the salary may land in the next month).
  if (facts.length >= 3 && now.income > 0) {
    const mean = now.income / facts.length;
    const low = facts.reduce((a, b) => (b.income < a.income ? b : a));
    const high = facts.reduce((a, b) => (b.income > a.income ? b : a));
    if (low.income < mean * 0.7) {
      out.push({
        section: "income",
        severity: "info",
        parts: [`A renda variou de `, { cents: low.income }, ` em ${monthName(low.month)} a `, { cents: high.income }, ` em ${monthName(high.month)}: o resultado do mês oscila junto.`],
      });
    }
  }

  // Savings: spending beyond income, a clear change of rate, and deposits beyond what was left.
  if (now.savingsRate !== null && now.savingsRate < 0) {
    out.push({ section: "savings", severity: "alert", parts: ["O gasto passou da renda no período: a taxa ficou negativa."] });
  } else if (now.savingsRate !== null && prev?.savingsRate != null && Math.abs(now.savingsRate - prev.savingsRate) >= 5) {
    const better = now.savingsRate > prev.savingsRate;
    out.push({
      section: "savings",
      severity: better ? "good" : "warn",
      parts: [`A taxa ${better ? "subiu" : "caiu"} para ${pct(now.savingsRate)}; era ${pct(prev.savingsRate)} ${input.against}.`],
    });
  }
  if (now.invested > 0 && now.result >= 0 && now.invested > now.result + MIN_CHANGE_CENTS) {
    out.push({ section: "savings", severity: "info", parts: ["Aplicou ", { cents: now.invested }, ", mais do que sobrou (", { cents: now.result }, "): a diferença veio do saldo."] });
  }

  // Composition: what recurring items and installments take of the income.
  if (now.income > 0) {
    const recurring = (now.composition.recurring / now.income) * 100;
    const installments = (now.composition.installments / now.income) * 100;
    if (recurring >= 30) {
      out.push({ section: "composition", severity: "warn", parts: [`Recorrentes levam ${pct(recurring)} da renda (`, { cents: Math.round(now.composition.recurring / facts.length) }, "/mês)."] });
    }
    if (installments >= 20) {
      out.push({ section: "composition", severity: "warn", parts: [`Parcelas levam ${pct(installments)} da renda (`, { cents: Math.round(now.composition.installments / facts.length) }, "/mês)."] });
    }
  }

  return out;
}

/** What a month's plan says, as `planMonth` returns it with the category names. */
export type PlanFacts = {
  month: YearMonth;
  income: number;
  budgets: number;
  beyondBudget: number;
  planned: number;
  goals: number;
  left: number;
  over: { name: string; budget: number | null; commitments: number }[];
};

/** A budget that went well above the spending in each of the last closed months. */
export type SlackBudget = { name: string; budget: number; averageSpent: number };

export type ProjectionRulesInput = {
  months: readonly YearMonth[];
  income: { monthly: number; day: number } | null;
  /** The scenario's daily balance, from today. */
  points: readonly { date: IsoDate; balance: number }[];
  lows: readonly { month: YearMonth; balance: number }[];
  /** Per month from the current one: income and spending, realized + known + estimated. */
  totals: readonly { month: YearMonth; income: number; spent: number }[] | null;
  /** Recurring + installments per month from the current one. */
  commitments: readonly { month: YearMonth; total: number }[];
  freed: readonly { month: YearMonth; amount: number; names: string[] }[];
  /** Capacity and the goals' asks per month from the next one; null without history. */
  capacity: readonly { month: YearMonth; capacity: number; need: number }[] | null;
  plan: PlanFacts | null;
  slack: readonly SlackBudget[];
};

export function projectionInsights(input: ProjectionRulesInput): Insight[] {
  const out: Insight[] = [];

  // Balance: when it may go below zero, or stays comfortable.
  if (input.income && input.lows.length > 0) {
    const negative = input.points.find((p) => p.balance < 0);
    if (negative) {
      const beforeIncome = Number(negative.date.slice(8, 10)) < input.income.day;
      out.push({
        section: "balance",
        severity: "alert",
        parts: [`O saldo pode ficar negativo em ${dayLabel(negative.date)}${beforeIncome ? `, antes da renda do dia ${input.income.day}` : ""}.`],
      });
    } else {
      const low = input.lows.reduce((a, b) => (b.balance < a.balance ? b : a));
      if (low.balance < LOW_BALANCE) out.push({ section: "balance", severity: "warn", parts: ["Em ", `${monthName(low.month)} o saldo pode chegar a `, { cents: low.balance }, "."] });
      else out.push({ section: "balance", severity: "good", parts: ["O saldo fica acima de ", { cents: LOW_BALANCE }, " em todos os meses do cenário."] });
    }
  }

  // Monthly: months whose spending goes past the income.
  if (input.totals) {
    const short = input.totals.filter((t) => t.spent > t.income);
    if (short.length > 0) {
      out.push({
        section: "monthly",
        severity: "warn",
        parts: [
          short.length === 1
            ? `Em ${monthName(short[0]!.month)} o gasto estimado passa da renda.`
            : `Em ${short.length} dos ${input.totals.length} meses o gasto estimado passa da renda (${short.map((t) => shortMonth(t.month)).join(", ")}).`,
        ],
      });
    }
  }

  // Commitments: more than half the income, and what ends inside the horizon.
  const next = input.commitments[1];
  if (input.income && next && next.total / input.income.monthly >= 0.5) {
    out.push({ section: "commitments", severity: "alert", parts: [`Recorrentes e parcelas levam mais da metade da renda estimada em ${monthName(next.month)}.`] });
  }
  if (input.freed.length > 0) {
    const amount = input.freed.reduce((a, f) => a + f.amount, 0);
    const count = input.freed.reduce((a, f) => a + f.names.length, 0);
    const last = input.freed.at(-1)!.month;
    out.push({
      section: "commitments",
      severity: "good",
      parts: [`Até ${monthName(last)}, o fim de ${count === 1 ? "uma compra parcelada" : `${count} compras parceladas`} libera `, { cents: amount }, "/mês."],
    });
  }

  // Plan: what doesn't fit, the commitments outside the budget, budgets that always go unused.
  const plan = input.plan;
  if (plan && plan.left < 0) {
    if (plan.planned > plan.income) {
      out.push({ section: "plan", severity: "alert", parts: ["Só o gasto planejado já passa da renda estimada em ", { cents: plan.planned - plan.income }, "."] });
    } else {
      out.push({ section: "plan", severity: "alert", parts: ["Os aportes das metas não cabem: depois do gasto planejado sobram ", { cents: plan.income - plan.planned }, " para ", { cents: plan.goals }, "."] });
    }
  }
  const worst = plan?.over[0];
  if (worst) {
    out.push({
      section: "plan",
      severity: "warn",
      parts:
        worst.budget === null
          ? [`${worst.name} tem `, { cents: worst.commitments }, " em compromissos e nenhum orçamento."]
          : [`${worst.name} tem `, { cents: worst.commitments }, " em compromissos para um orçamento de ", { cents: worst.budget }, "."],
    });
  }
  const loosest = [...input.slack].sort((a, b) => b.budget - b.averageSpent - (a.budget - a.averageSpent))[0];
  if (loosest) {
    out.push({
      section: "plan",
      severity: "info",
      parts: [`O orçamento de ${loosest.name} (`, { cents: loosest.budget }, ") ficou bem acima do gasto nos últimos meses (média ", { cents: loosest.averageSpent }, "): o plano pode estar folgado."],
    });
  }

  // Goals, all together: when the capacity covers what they ask.
  const cap = input.capacity;
  if (cap && cap.length > 0 && cap.some((c) => c.need > 0)) {
    const covered = (c: (typeof cap)[number]) => c.capacity >= c.need;
    if (cap.every(covered)) {
      out.push({ section: "goals", severity: "good", parts: [`A capacidade cobre as metas em todos os próximos ${cap.length} meses.`] });
    } else if (!covered(cap[0]!)) {
      const from = cap.find(covered);
      out.push(
        from
          ? { section: "goals", severity: "warn", parts: [`A capacidade passa a cobrir as metas em ${monthName(from.month)}.`] }
          : { section: "goals", severity: "alert", parts: [`Em nenhum dos próximos ${cap.length} meses a capacidade cobre as metas juntas.`] },
      );
    } else {
      const gap = cap.find((c) => !covered(c))!;
      out.push({ section: "goals", severity: "warn", parts: [`Em ${monthName(gap.month)} a capacidade não cobre as metas: faltam `, { cents: gap.need - gap.capacity }, "."] });
    }
  }

  return out;
}

/**
 * Budgets that stayed well above the spending in every one of the given closed months: at most
 * 70% used each month. Needs at least three months.
 */
export function slackBudgets(months: readonly { categories: readonly { id: string; name: string; spent: number; budget: number | null }[] }[]): SlackBudget[] {
  if (months.length < 3) return [];
  const byId = new Map<string, { name: string; budget: number; spent: number[] }>();
  for (const m of months) {
    for (const c of m.categories) {
      if (c.budget === null || c.budget <= 0 || c.spent > c.budget * 0.7) continue;
      const e = byId.get(c.id) ?? { name: c.name, budget: c.budget, spent: [] };
      e.spent.push(c.spent);
      // The latest month's budget: the one the plan uses.
      e.budget = c.budget;
      byId.set(c.id, e);
    }
  }
  return [...byId.values()]
    .filter((e) => e.spent.length === months.length && e.budget - Math.max(...e.spent) >= MIN_CHANGE_CENTS)
    .map((e) => ({ name: e.name, budget: e.budget, averageSpent: Math.round(e.spent.reduce((a, b) => a + b, 0) / e.spent.length) }));
}
