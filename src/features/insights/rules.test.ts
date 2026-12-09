import { describe, expect, it } from "vitest";
import type { MonthFacts } from "./history";
import { historyInsights, pick, projectionInsights, slackBudgets, type Insight, type ProjectionRulesInput } from "./rules";

const month = (m: string, income: number, spent: number, more: Partial<MonthFacts> = {}): MonthFacts => ({
  month: m,
  income,
  spent,
  byGroup: new Map([["food", spent]]),
  composition: { installments: 0, recurring: 0, other: spent },
  invested: 0,
  ...more,
});

const text = (i: Insight) => i.parts.map((p) => (typeof p === "string" ? p : `R$${p.cents / 100}`)).join("");
const base = { before: null, categorized: true, groupName: (k: string) => (k === "food" ? "Alimentação" : k), against: "nos 3 meses anteriores" };

describe("historyInsights", () => {
  it("celebrates a streak of positive months and flags the last ones short", () => {
    const up = historyInsights({ ...base, facts: [month("2026-06", 100, 200), month("2026-07", 300, 100), month("2026-08", 300, 100), month("2026-09", 300, 100)] });
    expect(up.map(text)).toContain("3 meses seguidos com sobra.");
    const down = historyInsights({ ...base, facts: [month("2026-08", 300, 100), month("2026-09", 100, 200), month("2026-10", 100, 200)] });
    expect(down.find((i) => i.section === "result")).toMatchObject({ severity: "alert", parts: ["Faltou dinheiro nos últimos 2 meses."] });
  });

  it("names a group's change only past 15% and R$ 100, with categorized windows", () => {
    const out = historyInsights({ ...base, facts: [month("2026-11", 500000, 120000)], before: [month("2026-10", 500000, 90000)] });
    // 2 months across both windows: not enough.
    expect(out.filter((i) => i.section === "spending")).toEqual([]);

    const now = [month("2026-11", 500000, 60000), month("2026-12", 500000, 60000)];
    const prev = [month("2026-09", 500000, 45000), month("2026-10", 500000, 45000)];
    const spending = historyInsights({ ...base, facts: now, before: prev }).filter((i) => i.section === "spending");
    expect(spending.map(text)).toEqual(["Alimentação: R$300 a mais (33%) que nos 3 meses anteriores."]);
    expect(historyInsights({ ...base, facts: now, before: prev, categorized: false }).filter((i) => i.section === "spending")).toEqual([]);

    // 33% but only R$ 30: too small to mention.
    const small = historyInsights({ ...base, facts: [month("2026-11", 0, 12000), month("2026-12", 0, 12000)], before: [month("2026-09", 0, 10500), month("2026-10", 0, 10500)] });
    expect(small.filter((i) => i.section === "spending")).toEqual([]);
  });

  it("weighs recurring items and installments against the income", () => {
    const facts = [month("2026-11", 100000, 60000, { composition: { recurring: 35000, installments: 5000, other: 20000 } })];
    const out = historyInsights({ ...base, facts }).filter((i) => i.section === "composition");
    expect(out.map(text)).toEqual(["Recorrentes levam 35% da renda (R$350/mês)."]);
  });

  it("flags a negative savings rate and deposits beyond what was left", () => {
    expect(historyInsights({ ...base, facts: [month("2026-11", 100, 200)] }).find((i) => i.section === "savings")?.severity).toBe("alert");
    const out = historyInsights({ ...base, facts: [month("2026-11", 500000, 400000, { invested: 300000 })] });
    expect(out.filter((i) => i.section === "savings").map(text)).toEqual(["Aplicou R$3000, mais do que sobrou (R$1000): a diferença veio do saldo."]);
  });
});

const projection = (more: Partial<ProjectionRulesInput> = {}): ProjectionRulesInput => ({
  months: ["2026-12", "2027-01", "2027-02"],
  income: { monthly: 500000, day: 5 },
  points: [
    { date: "2026-12-20", balance: 300000 },
    { date: "2027-01-03", balance: 200000 },
  ],
  lows: [
    { month: "2026-12", balance: 300000 },
    { month: "2027-01", balance: 200000 },
  ],
  totals: null,
  commitments: [
    { month: "2026-12", total: 100000 },
    { month: "2027-01", total: 100000 },
  ],
  freed: [],
  capacity: null,
  plan: null,
  slack: [],
  ...more,
});

describe("projectionInsights", () => {
  it("says when the balance may go negative, and if that is before the income", () => {
    const out = projectionInsights(projection({ points: [{ date: "2027-01-03", balance: -100 }] }));
    expect(out.filter((i) => i.section === "balance").map(text)).toEqual(["O saldo pode ficar negativo em 3 de jan, antes da renda do dia 5."]);
    expect(projectionInsights(projection()).find((i) => i.section === "balance")?.severity).toBe("good");
  });

  it("adds up what installments ending in the horizon free", () => {
    const out = projectionInsights(projection({ freed: [{ month: "2027-01", amount: 30000, names: ["SOFA"] }, { month: "2027-02", amount: 20000, names: ["TV", "CAMA"] }] }));
    expect(out.filter((i) => i.section === "commitments").map(text)).toEqual(["Até fevereiro, o fim de 3 compras parceladas libera R$500/mês."]);
  });

  it("finds when the capacity starts to cover the goals together", () => {
    const capacity = [
      { month: "2027-01", capacity: 100000, need: 150000 },
      { month: "2027-02", capacity: 160000, need: 150000 },
    ];
    expect(projectionInsights(projection({ capacity })).filter((i) => i.section === "goals").map(text)).toEqual(["A capacidade passa a cobrir as metas em fevereiro."]);
    const never = capacity.map((c) => ({ ...c, capacity: 0 }));
    expect(projectionInsights(projection({ capacity: never })).find((i) => i.section === "goals")?.severity).toBe("alert");
  });

  it("says why the plan doesn't fit and which category is past its budget", () => {
    const plan = { month: "2027-01", income: 500000, budgets: 300000, beyondBudget: 20000, planned: 320000, goals: 250000, left: -70000, over: [{ name: "Assinaturas", budget: 30000, commitments: 38000 }] };
    expect(projectionInsights(projection({ plan })).filter((i) => i.section === "plan").map(text)).toEqual([
      "Os aportes das metas não cabem: depois do gasto planejado sobram R$1800 para R$2500.",
      "Assinaturas tem R$380 em compromissos para um orçamento de R$300.",
    ]);
  });
});

describe("slackBudgets", () => {
  const m = (spent: number) => ({ categories: [{ id: "fun", name: "Lazer", spent, budget: 50000 }] });

  it("finds a budget used at most 70% in every closed month", () => {
    expect(slackBudgets([m(20000), m(30000), m(25000)])).toEqual([{ name: "Lazer", budget: 50000, averageSpent: 25000 }]);
    expect(slackBudgets([m(20000), m(40000), m(25000)])).toEqual([]);
    expect(slackBudgets([m(20000), m(30000)])).toEqual([]);
  });
});

describe("pick", () => {
  it("keeps the two most serious of a section", () => {
    const i = (severity: Insight["severity"]): Insight => ({ section: "plan", severity, parts: [severity] });
    expect(pick([i("info"), i("good"), i("alert"), i("warn")], "plan").map((x) => x.severity)).toEqual(["alert", "warn"]);
  });
});
