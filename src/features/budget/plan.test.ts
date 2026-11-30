import { describe, expect, it } from "vitest";
import { averageWindow, capRows, categorySpending, dailySpent, installmentsInMonth, monthPlan, recurringInMonth, splitNets } from "./plan";

describe("monthPlan", () => {
  it("income → fixed → save → free, and spending takes from free", () => {
    expect(
      monthPlan({
        carry: 0,
        income: 300000,
        fixed: [{ expected: 35000, actual: 0 }],
        save: 90000,
        spent: 98000,
      }),
    ).toEqual({ carry: 0, income: 300000, fixed: 35000, save: 90000, free: 175000, spent: 98000, left: 77000 });
  });

  it("starts from what the month before left, short or over", () => {
    expect(monthPlan({ carry: -134846, income: 557351, fixed: [{ expected: 104726, actual: 0 }], save: 187439, spent: 0 }).free).toBe(130340);
  });

  it("counts a charged fixed item once, at the larger of estimate and charge", () => {
    const plan = monthPlan({
      carry: 0,
      income: 100000,
      fixed: [
        { expected: 5000, actual: 5490 },
        { expected: 12000, actual: 11000 },
        { expected: 2000, actual: 0 },
      ],
      save: 0,
      spent: 0,
    });
    expect(plan.fixed).toBe(5490 + 12000 + 2000);
  });

  it("goes negative when spending passes what was free", () => {
    expect(monthPlan({ carry: 0, income: 100000, fixed: [], save: 60000, spent: 50000 }).left).toBe(-10000);
  });
});

describe("recurringInMonth", () => {
  const base = { cadence: "monthly" as const, month: null, startDate: "2026-01-01", endedAt: null, direction: "out" as const };
  it("lists what the month expects and what it charged, by date", () => {
    const rows = recurringInMonth(
      [
        { ...base, id: "disney", name: "Disney+", day: 5, expectedAmount: 6990, occurrences: [{ date: "2026-11-05", amount: -6990 }] },
        { ...base, id: "ifood", name: "Clube Ifood", day: 21, expectedAmount: 1290, occurrences: [] },
        { ...base, id: "ipva", name: "IPVA", cadence: "yearly", month: 1, day: 10, expectedAmount: 90000, occurrences: [] },
      ],
      new Map(),
      "2026-11",
    );
    expect(rows).toEqual([
      { id: "disney", name: "Disney+", date: "2026-11-05", expected: 6990, actual: 6990 },
      { id: "ifood", name: "Clube Ifood", date: "2026-11-21", expected: 1290, actual: 0 },
    ]);
  });

  it("leaves out skipped periods, ended items and inflows, but keeps an unexpected charge", () => {
    const rows = recurringInMonth(
      [
        { ...base, id: "a", name: "Pulado", day: 5, expectedAmount: 100, occurrences: [] },
        { ...base, id: "b", name: "Cancelado", day: 5, expectedAmount: 100, endedAt: "2026-10-31", occurrences: [] },
        { ...base, id: "c", name: "Salário", day: 5, expectedAmount: 100, direction: "in", occurrences: [] },
        { ...base, id: "d", name: "Anual adiantado", cadence: "yearly", month: 12, day: 1, expectedAmount: 500, occurrences: [{ date: "2026-11-28", amount: -500 }] },
      ],
      new Map([["a", ["2026-11"]]]),
      "2026-11",
    );
    expect(rows).toEqual([{ id: "d", name: "Anual adiantado", date: null, expected: 0, actual: 500 }]);
  });
});

describe("splitNets", () => {
  it("puts inflow categories on the income side and the rest in spending", () => {
    const nets = new Map([
      ["salario", 202361],
      ["reembolsos", 21300],
      ["alimentacao", -62827],
      ["transporte", -59376],
    ]);
    expect(splitNets({ nets, uncategorized: { inflow: 1000, outflow: -500 } })).toEqual({
      received: 202361 + 21300 + 1000,
      spent: 62827 + 59376 + 500,
    });
  });
});

describe("categorySpending", () => {
  it("adds the subcategories to a top-level category and counts an inflow net as nothing", () => {
    const categories = [
      { id: "transp", parentId: null },
      { id: "uber", parentId: "transp" },
      { id: "gifts", parentId: null },
    ];
    const nets = new Map([
      ["transp", -10000],
      ["uber", -5000],
      ["gifts", 3000],
    ]);
    expect(Object.fromEntries(categorySpending(categories, nets))).toEqual({ transp: 15000, uber: 5000, gifts: 0 });
  });
});

describe("capRows", () => {
  const categories = [
    { id: "transp", name: "Transporte", color: "#0ea5e9", parentId: null },
    { id: "uber", name: "Uber/99", color: "#0ea5e9", parentId: "transp" },
    { id: "comb", name: "Combustível", color: "#0ea5e9", parentId: "transp" },
    { id: "lazer", name: "Lazer", color: "#f43f5e", parentId: null },
    { id: "saude", name: "Saúde", color: "#22c55e", parentId: null },
    { id: "salario", name: "Salário", color: "#16a34a", parentId: null },
  ];
  it("rolls subcategories into the parent, lists capped children under it and skips inflows", () => {
    const rows = capRows({
      categories,
      nets: new Map([
        ["transp", -10000],
        ["uber", -30000],
        ["comb", -19376],
        ["lazer", -25117],
        ["salario", 202361],
      ]),
      caps: new Map([
        ["transp", 50000],
        ["uber", 25000],
        ["saude", 20000],
      ]),
    });
    expect(rows.map((r) => [r.name, r.spent, r.cap])).toEqual([
      ["Transporte", 59376, 50000],
      ["Uber/99", 30000, 25000],
      ["Lazer", 25117, null],
      ["Saúde", 0, 20000],
    ]);
  });
});

describe("installmentsInMonth", () => {
  const plans = [
    { description: "TICKETMASTER", amount: 19256, upcoming: [{ date: "2026-12-14" }, { date: "2027-01-14" }] },
    { description: "PAYPAL", amount: 3349, upcoming: [{ date: "2026-12-03" }] },
    { description: "KIWIFY", amount: 516, upcoming: [{ date: "2027-01-20" }] },
  ];

  it("sums the month's installments and names the purchases that end in it", () => {
    expect(installmentsInMonth(plans, "2026-12")).toEqual({ amount: 22605, count: 2, ending: [{ description: "PAYPAL", amount: 3349 }] });
    expect(installmentsInMonth(plans, "2027-01")).toEqual({
      amount: 19772,
      count: 2,
      ending: [
        { description: "TICKETMASTER", amount: 19256 },
        { description: "KIWIFY", amount: 516 },
      ],
    });
    expect(installmentsInMonth(plans, "2027-02")).toEqual({ amount: 0, count: 0, ending: [] });
  });
});

describe("dailySpent", () => {
  it("accumulates the spending categories with their refunds and the uncategorized outflows", () => {
    const nets = new Map([
      ["food", -9000],
      ["salary", 300000],
    ]);
    const rows = [
      { date: "2026-11-01", categoryId: "food", net: -5000, outflow: -5000 },
      { date: "2026-11-01", categoryId: "salary", net: 300000, outflow: 0 },
      { date: "2026-11-02", categoryId: null, net: 1000, outflow: -2000 },
      { date: "2026-11-03", categoryId: "food", net: -4000, outflow: -6000 },
    ];
    expect(dailySpent(rows, nets, 4)).toEqual([5000, 7000, 11000, 11000]);
  });
});

describe("averageWindow", () => {
  it("takes the last complete months", () => {
    expect(averageWindow("2027-03", "2026-09", 3)).toEqual({ from: "2026-12", count: 3 });
  });

  it("starts no earlier than the categorized history", () => {
    expect(averageWindow("2026-11", "2026-09", 3)).toEqual({ from: "2026-09", count: 2 });
  });

  it("is empty before a complete categorized month", () => {
    expect(averageWindow("2026-09", "2026-09", 3)).toBeNull();
  });
});
