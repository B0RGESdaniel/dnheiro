import { describe, expect, it } from "vitest";
import { balanceInsights, pick, planInsights, spendingInsights, type Insight, type SpendingDetail } from "./rules";

const text = (i: Insight) => i.parts.map((p) => (typeof p === "string" ? p : `R$${p.cents / 100}`)).join("");

describe("spendingInsights", () => {
  const row = (month: string, categoryId: string | null, key: string, spent: number): SpendingDetail => ({ month, categoryId, key, label: key, spent });
  const names: Record<string, string> = { food: "Restaurantes", home: "Casa", taxes: "Impostos" };
  const input = (detail: SpendingDetail[]) => ({
    month: "2026-11",
    baseline: ["2026-09", "2026-10"],
    detail,
    categoryName: (id: string) => names[id]!,
    excluded: new Set(["taxes"]),
  });

  it("explains a rise by its category and merchant, against the user's own average", () => {
    const out = spendingInsights(
      input([
        row("2026-09", "home", "RENT", 200000),
        row("2026-10", "home", "RENT", 200000),
        row("2026-11", "home", "RENT", 200000),
        row("2026-09", "food", "IFOOD", 20000),
        row("2026-10", "food", "IFOOD", 20000),
        row("2026-11", "food", "IFOOD", 50000),
        row("2026-11", "food", "PADARIA", 10000),
        row("2026-11", "taxes", "IPVA", 300000),
      ]),
    );
    expect(out.map(text)).toEqual(["Em nov você gastou R$400 a mais que sua média de set–out. Só Restaurantes subiu R$400, principalmente IFOOD (R$300 a mais)."]);
  });

  it("notes a category that rises every month", () => {
    const out = spendingInsights(
      input([
        row("2026-09", "food", "IFOOD", 20000),
        row("2026-10", "food", "IFOOD", 25000),
        row("2026-11", "food", "IFOOD", 32000),
        row("2026-09", "home", "RENT", 200000),
        row("2026-10", "home", "RENT", 200000),
        row("2026-11", "home", "RENT", 190000),
      ]),
    );
    expect(out.map(text)).toEqual(["Restaurantes sobe há 2 meses seguidos: de R$200 em set para R$320 em nov."]);
  });

  it("needs two months of baseline", () => {
    expect(spendingInsights({ ...input([row("2026-11", "food", "IFOOD", 90000)]), baseline: ["2026-10"] })).toEqual([]);
  });
});

describe("planInsights", () => {
  it("closes the month with the usual spending and names where the plan is furthest from it", () => {
    const out = planInsights({
      month: "2027-01",
      left: 10000,
      basis: ["2026-09", "2026-10", "2026-11"],
      gaps: [
        { name: "Mercado", budgeted: true, planned: 100000, usual: 140000 },
        { name: "Lazer", budgeted: true, planned: 50000, usual: 15000 },
        { name: "Farmácia", budgeted: false, planned: 0, usual: 20000 },
        { name: "Pets", budgeted: true, planned: 10000, usual: 9000 },
      ],
    });
    expect(out.map((i) => i.severity)).toEqual(["alert", "info"]);
    expect(out.map(text)).toEqual([
      "Pelo que você costuma gastar (set–nov), janeiro fecha com falta de R$140, não sobra de R$100 como no plano.",
      "Por mês, em média: Mercado passa R$400 do orçado, Lazer deixa R$350 sobrando e Farmácia gasta R$200 sem orçamento.",
    ]);
  });
});

describe("balanceInsights", () => {
  const base = {
    income: { day: 5 },
    lows: [],
    known: [{ date: "2027-01-03", amount: -230000, label: "Fatura Nubank" }],
  };

  it("names what takes the balance below zero and how much is missing", () => {
    const out = balanceInsights({
      ...base,
      points: [
        { date: "2026-12-20", balance: 150000 },
        { date: "2027-01-03", balance: -80000 },
      ],
    });
    expect(out.map(text)).toEqual(["Em 3 de jan o saldo pode ficar R$800 negativo, com Fatura Nubank (R$2300) no dia 3, antes da renda do dia 5. Para não faltar, seriam R$800 a mais na conta até lá."]);
  });

  it("with room to spare, says how much could be invested today", () => {
    const out = balanceInsights({ ...base, points: [{ date: "2027-01-03", balance: 600000 }] });
    expect(out.map(text)).toEqual(["Mesmo no ponto mais baixo (3 de jan) sobra folga: dá para aplicar até R$5000 hoje sem o saldo do cenário cair abaixo de R$1000."]);
  });

  it("reads the pace of the monthly lows", () => {
    const lows = ["2026-12", "2027-01", "2027-02", "2027-03"].map((month, i) => ({ month, balance: 500000 - i * 50000 }));
    const out = balanceInsights({ ...base, points: [{ date: "2026-12-20", balance: 500000 }], lows });
    expect(out.map(text)).toContain("O mínimo de cada mês cai cerca de R$500 por mês de jan a mar: no cenário sai mais do que entra.");
  });
});

describe("pick", () => {
  it("keeps the two most serious of a section", () => {
    const i = (severity: Insight["severity"]): Insight => ({ section: "plan", severity, parts: [severity] });
    expect(pick([i("info"), i("good"), i("alert"), i("warn")], "plan").map((x) => x.severity)).toEqual(["alert", "warn"]);
  });
});
