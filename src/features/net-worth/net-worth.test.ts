import { describe, expect, it } from "vitest";
import {
  cardDebtOf,
  groupInvestments,
  investmentTerms,
  netWorthOf,
  shortInvestmentName,
  type InvestmentLike,
} from "./net-worth";

const inv = (overrides: Partial<InvestmentLike>): InvestmentLike => ({
  id: "x",
  name: "X",
  type: "FIXED_INCOME",
  subtype: "CDB",
  status: "ACTIVE",
  balance: 100,
  investedAmount: null,
  dueDate: null,
  rate: null,
  rateType: null,
  ...overrides,
});

describe("netWorthOf", () => {
  it("subtracts card debt from cash and investments", () => {
    expect(netWorthOf({ cash: 1000, investments: 500, cardDebt: 300 })).toBe(1200);
  });
});

describe("cardDebtOf", () => {
  it("adds the open bill and unpaid bills of every card", () => {
    expect(cardDebtOf([{ openAmount: 100, unpaid: [{ owed: 50 }, { owed: 25 }] }, { openAmount: 10, unpaid: [] }])).toBe(185);
  });
});

describe("groupInvestments", () => {
  it("groups active holdings by class, largest group and holding first", () => {
    const groups = groupInvestments([
      inv({ id: "cdb1", balance: 500 }),
      inv({ id: "cdb2", balance: 600 }),
      inv({ id: "vale", type: "EQUITY", subtype: "STOCK", balance: 400 }),
      inv({ id: "xpml", type: "EQUITY", subtype: "REAL_ESTATE_FUND", balance: 1800 }),
      inv({ id: "old", status: "TOTAL_WITHDRAWAL", balance: 0 }),
    ]);
    expect(groups.map((g) => [g.label, g.total, g.items.map((i) => i.id)])).toEqual([
      ["Fundos imobiliários", 1800, ["xpml"]],
      ["Renda fixa", 1100, ["cdb2", "cdb1"]],
      ["Ações", 400, ["vale"]],
    ]);
  });

  it("puts unknown types under Outros", () => {
    expect(groupInvestments([inv({ type: "COE" })])[0]?.label).toBe("Outros");
  });
});

describe("shortInvestmentName", () => {
  it("keeps product and issuer", () => {
    expect(shortInvestmentName("CDB - NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO")).toBe("CDB - NU FINANCEIRA S.A.");
    expect(shortInvestmentName("VALE3")).toBe("VALE3");
  });
});

describe("investmentTerms", () => {
  it.each([
    [{ rate: 115, rateType: "CDI", dueDate: "2027-11-03" }, "115% do CDI · vence 03/11/2027"],
    [{ rate: 6.5, rateType: "IPCA", dueDate: null }, "IPCA + 6,5% a.a."],
    [{ rate: 12, rateType: null, dueDate: null }, "12% a.a."],
    [{ rate: null, rateType: null, dueDate: null }, ""],
  ])("%o → %s", (input, expected) => {
    expect(investmentTerms(input)).toBe(expected);
  });
});
