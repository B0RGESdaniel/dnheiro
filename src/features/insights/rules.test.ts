import { describe, expect, it } from "vitest";
import {
  balanceInsights,
  committedInsights,
  compositionInsights,
  goalsInsights,
  pick,
  planInsights,
  resultInsights,
  savingsInsights,
  spendingInsights,
  type Insight,
  type SpendingDetail,
} from "./rules";

const text = (i: Insight) => i.parts.map((p) => (typeof p === "string" ? p : `R$${p.cents / 100}`)).join("");

describe("resultInsights", () => {
  it("says when lower spending made up for lower income", () => {
    const out = resultInsights({ income: 900000, spent: 600000 }, { income: 1000000, spent: 800000 });
    expect(out.map(text)).toEqual(["A renda caiu R$1000, mas o gasto caiu mais (R$2000): o resultado ficou R$1000 melhor."]);
    expect(out[0]!.severity).toBe("good");
  });

  it("says when a raise was eaten by spending", () => {
    const out = resultInsights({ income: 1100000, spent: 1000000 }, { income: 1000000, spent: 800000 });
    expect(out.map(text)).toEqual(["A renda subiu R$1000, mas o gasto subiu mais (R$2000): o resultado ficou R$1000 pior."]);
  });

  it("stays silent when only one moved or both pushed the same way", () => {
    expect(resultInsights({ income: 1000000, spent: 600000 }, { income: 1000000, spent: 800000 })).toEqual([]);
    expect(resultInsights({ income: 1100000, spent: 700000 }, { income: 1000000, spent: 800000 })).toEqual([]);
    expect(resultInsights({ income: 1000000, spent: 600000 }, null)).toEqual([]);
  });
});

describe("spendingInsights", () => {
  const row = (month: string, categoryId: string | null, key: string, spent: number): SpendingDetail => ({ month, categoryId, key, label: key, spent });
  const names: Record<string, string> = { food: "Restaurantes", home: "Casa", tech: "Eletrônicos", taxes: "Impostos" };
  const input = (detail: SpendingDetail[]) => ({
    months: ["2026-10", "2026-11"],
    before: ["2026-08", "2026-09"],
    detail,
    categoryName: (id: string) => names[id]!,
    excluded: new Set(["taxes"]),
  });

  it("reads a rise from a single purchase as a one-off, not a habit", () => {
    const out = spendingInsights(
      input([
        row("2026-08", "tech", "AMAZON", 5000),
        row("2026-09", "tech", "AMAZON", 5000),
        row("2026-10", "tech", "AMAZON", 5000),
        row("2026-11", "tech", "AMAZON", 5000),
        row("2026-11", "tech", "FAST SHOP", 300000),
        row("2026-11", "taxes", "IPVA", 400000),
      ]),
    );
    expect(out.map(text)).toEqual(["O aumento em Eletrônicos vem de um gasto pontual: FAST SHOP (R$3000, só em nov). Sem ele, a categoria ficou estável."]);
  });

  it("reads a rise in most months as a habit, with the merchant behind it", () => {
    const out = spendingInsights(
      input([
        row("2026-08", "food", "IFOOD", 20000),
        row("2026-09", "food", "IFOOD", 20000),
        row("2026-10", "food", "IFOOD", 45000),
        row("2026-11", "food", "IFOOD", 45000),
        row("2026-11", "food", "PADARIA", 2000),
      ]),
    );
    expect(out.map(text)).toEqual(["Restaurantes subiu R$260 por mês (130%) e ficou acima em 2 de 2 meses, principalmente IFOOD."]);
    expect(out[0]!.severity).toBe("warn");
  });

  it("explains a fall by the one-off of the compared period", () => {
    const out = spendingInsights(
      input([
        row("2026-08", "home", "LEROY", 250000),
        row("2026-08", "home", "RENT", 200000),
        row("2026-09", "home", "RENT", 200000),
        row("2026-10", "home", "RENT", 200000),
        row("2026-11", "home", "RENT", 200000),
      ]),
    );
    expect(out.map(text)).toEqual(["A queda em Casa é porque LEROY (R$2500, em ago) não se repetiu."]);
  });

  it("stays silent on a rise in a single month that isn't one purchase", () => {
    const out = spendingInsights(
      input([
        row("2026-08", "food", "IFOOD", 20000),
        row("2026-09", "food", "IFOOD", 20000),
        row("2026-10", "food", "IFOOD", 20000),
        row("2026-11", "food", "IFOOD", 70000),
      ]),
    );
    expect(out).toEqual([]);
  });

  it("needs a compared period of the same length", () => {
    expect(spendingInsights({ ...input([row("2026-11", "food", "IFOOD", 90000)]), before: [] })).toEqual([]);
  });
});

describe("compositionInsights", () => {
  it("reads the fixed cost per month, what drove it and its weight on income", () => {
    const out = compositionInsights({
      months: 2,
      now: { recurring: 200000, installments: 160000, income: 1200000 },
      before: { recurring: 200000, installments: 40000 },
    });
    expect(out.map(text)).toEqual(["Recorrentes e parcelas passaram de R$1200 para R$1800 por mês, pelas parcelas; no período, 30% da renda."]);
  });

  it("ignores small changes", () => {
    expect(compositionInsights({ months: 2, now: { recurring: 205000, installments: 0, income: 0 }, before: { recurring: 200000, installments: 0 } })).toEqual([]);
  });
});

describe("savingsInsights", () => {
  it("compares what was left with what was invested, over three months or more", () => {
    expect(savingsInsights({ months: 3, result: 300000, invested: 100000 }).map(text)).toEqual([
      "Sobraram R$3000 no período e R$1000 foram para investimentos: R$2000 não foi aplicado.",
    ]);
    expect(savingsInsights({ months: 2, result: 300000, invested: 0 })).toEqual([]);
    expect(savingsInsights({ months: 6, result: 300000, invested: 280000 })).toEqual([]);
  });
});

describe("balanceInsights", () => {
  const base = {
    income: { day: 5 },
    known: [{ date: "2027-01-03", amount: -230000, label: "Fatura Nubank" }],
    points: [
      { date: "2026-12-20", balance: 150000 },
      { date: "2027-01-03", balance: -80000 },
    ],
  };

  it("when it rests on the estimate, says how much less a month avoids it", () => {
    const out = balanceInsights({ ...base, cut: 40000, fixedLow: 20000, goals: 0 });
    expect(out[0]!.severity).toBe("warn");
    expect(out.map(text)).toEqual([
      "Se o gasto variável seguir a média, o saldo fica negativo no início de janeiro, com Fatura Nubank (R$2300) no dia 3, antes da renda do dia 5. Cerca de R$400 a menos por mês nele evita isso.",
    ]);
  });

  it("says the goals' asks are in the scenario, which Renda e gasto doesn't show", () => {
    const out = balanceInsights({ ...base, points: [{ date: "2027-01-28", balance: 50000 }], known: [], cut: 0, fixedLow: 90000, goals: 80000 });
    expect(out.map(text)).toEqual(["O ponto mais baixo fica no fim de janeiro, com R$500. O cenário também tira R$800/mês de aportes das metas, que Renda e gasto não mostra."]);
  });

  it("when the known commitments alone do it, alerts", () => {
    const out = balanceInsights({ ...base, cut: null, fixedLow: -30000, goals: 0 });
    expect(out[0]!.severity).toBe("alert");
    expect(text(out[0]!)).toContain("Não depende do gasto variável: só renda, compromissos e aportes das metas já levam a R$300 negativos.");
  });

  it("stays silent with room to spare", () => {
    expect(balanceInsights({ ...base, points: [{ date: "2027-01-03", balance: 600000 }], cut: 0, fixedLow: 900000, goals: 80000 })).toEqual([]);
  });
});

describe("committedInsights", () => {
  const commitments = [
    { month: "2027-01", total: 600000 },
    { month: "2027-02", total: 600000 },
    { month: "2027-03", total: 450000 },
  ];

  it("over half the income, says when installments ending bring it down and what they free", () => {
    const out = committedInsights({ income: 1000000, commitments, freed: [{ month: "2027-03", amount: 150000, names: ["Geladeira", "Sofá"] }] });
    expect(out.map(text)).toEqual(["Mais da metade da renda estimada já sai em recorrentes e parcelas; cai para 45% em março com o fim de parcelas que liberam R$1500/mês."]);
  });

  it("stays silent below half", () => {
    expect(committedInsights({ income: 2000000, commitments, freed: [] })).toEqual([]);
  });
});

describe("goalsInsights", () => {
  it("says when the capacity starts to cover the goals, and why", () => {
    const rows = [
      { month: "2027-01", capacity: 50000, need: 100000 },
      { month: "2027-02", capacity: 150000, need: 100000 },
    ];
    const out = goalsInsights({ rows, freed: [{ month: "2027-02", amount: 100000, names: ["Notebook", "Sofá", "TV"] }] });
    expect(out.map(text)).toEqual(["Com o fim de parcelas, que liberam R$1000/mês, a capacidade de guardar passa a cobrir os aportes das metas a partir de fevereiro."]);
    expect(goalsInsights({ rows, freed: [] }).map(text)).toEqual(["A partir de fevereiro a capacidade de guardar passa a cobrir os aportes das metas."]);
  });

  it("says when it stops covering them", () => {
    const rows = [
      { month: "2027-01", capacity: 150000, need: 100000 },
      { month: "2027-02", capacity: 150000, need: 200000 },
    ];
    expect(goalsInsights({ rows, freed: [] }).map(text)).toEqual(["Em fevereiro a capacidade de guardar deixa de cobrir os aportes das metas: faltam R$500."]);
  });
});

describe("planInsights", () => {
  it("closes the month with the usual spending and names only the steady gaps", () => {
    const out = planInsights({
      month: "2027-01",
      left: 10000,
      usualLeft: -15000,
      basis: ["2026-09", "2026-10", "2026-11"],
      gaps: [
        { name: "Mercado", budgeted: true, planned: 100000, usual: 140000, steady: true },
        { name: "Lazer", budgeted: true, planned: 50000, usual: 15000, steady: true },
        { name: "Viagem", budgeted: false, planned: 0, usual: 20000, steady: false },
      ],
    });
    expect(out.map((i) => i.severity)).toEqual(["alert", "info"]);
    expect(out.map(text)).toEqual([
      "Pelo que você costuma gastar (set–nov), janeiro fecha com falta de R$150, não sobra de R$100 como no plano.",
      "Todo mês: Mercado passa R$400 do orçado e Lazer deixa R$350 sobrando.",
    ]);
  });

  it("closes the month with the same figure as Viabilidade das metas", () => {
    const row = { capacity: 297210, need: 347489 };
    const out = planInsights({ month: "2027-01", left: 20000, usualLeft: row.capacity - row.need, basis: ["2026-11"], gaps: [] });
    expect(text(out[0]!)).toContain("falta de R$502.79");
  });

  it("stays silent when the usual spending matches the plan", () => {
    expect(planInsights({ month: "2027-01", left: 20000, usualLeft: 15000, basis: ["2026-11"], gaps: [] })).toEqual([]);
  });
});

describe("pick", () => {
  it("keeps the two most serious of a section", () => {
    const i = (severity: Insight["severity"]): Insight => ({ section: "plan", severity, parts: [severity] });
    expect(pick([i("info"), i("good"), i("alert"), i("warn")], "plan").map((x) => x.severity)).toEqual(["alert", "warn"]);
  });
});
