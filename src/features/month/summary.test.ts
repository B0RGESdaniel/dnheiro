import { describe, expect, it } from "vitest";
import { summarizeMonth } from "./summary";

const categories = [
  { id: "food", name: "Alimentação", color: "#f97316" },
  { id: "transport", name: "Transporte", color: "#0ea5e9" },
  { id: "salary", name: "Salário", color: "#22c55e" },
  { id: "refunds", name: "Reembolsos", color: "#06b6d4" },
];

describe("summarizeMonth", () => {
  it("totals income, expense and balance", () => {
    const s = summarizeMonth(
      [
        { categoryId: "salary", inflow: 500000, outflow: 0 },
        { categoryId: "food", inflow: 0, outflow: -30000 },
        { categoryId: null, inflow: 1000, outflow: -5000 },
      ],
      categories,
    );
    expect(s).toMatchObject({ income: 501000, expense: -35000, balance: 466000 });
  });

  it("nets refunds against the category's spending", () => {
    const s = summarizeMonth([{ categoryId: "food", inflow: 350, outflow: -10350 }], categories);
    expect(s.spending).toEqual([
      { categoryId: "food", name: "Alimentação", color: "#f97316", amount: 10000, share: 1 },
    ]);
    expect(s.earnings).toEqual([]);
  });

  it("lists a category with positive net under earnings", () => {
    const s = summarizeMonth([{ categoryId: "refunds", inflow: 9000, outflow: -1000 }], categories);
    expect(s.earnings[0]).toMatchObject({ categoryId: "refunds", amount: 8000 });
    expect(s.spending).toEqual([]);
  });

  it("splits uncategorized money by direction", () => {
    const s = summarizeMonth([{ categoryId: null, inflow: 2000, outflow: -6000 }], categories);
    expect(s.spending).toEqual([{ categoryId: null, name: "Sem categoria", color: null, amount: 6000, share: 1 }]);
    expect(s.earnings).toEqual([{ categoryId: null, name: "Sem categoria", color: null, amount: 2000, share: 1 }]);
  });

  it("sorts by amount and computes shares of the list total", () => {
    const s = summarizeMonth(
      [
        { categoryId: "transport", inflow: 0, outflow: -2500 },
        { categoryId: "food", inflow: 0, outflow: -7500 },
      ],
      categories,
    );
    expect(s.spending.map((c) => [c.categoryId, c.share])).toEqual([
      ["food", 0.75],
      ["transport", 0.25],
    ]);
  });

  it("drops categories that net to zero and handles an empty month", () => {
    expect(summarizeMonth([{ categoryId: "food", inflow: 500, outflow: -500 }], categories).spending).toEqual([]);
    expect(summarizeMonth([], categories)).toEqual({ income: 0, expense: 0, balance: 0, spending: [], earnings: [] });
  });
});
