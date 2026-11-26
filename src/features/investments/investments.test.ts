import { describe, expect, it } from "vitest";
import { diversification, incomeSince, investmentLabel, monthlyHistory, movementKind, type HoldingLike, type Movement } from "./investments";

const move = (date: string, type: string, movementType: string, amount: number, id = "a"): Movement => ({
  investmentExternalId: id,
  date,
  type,
  movementType,
  amount,
});

describe("movementKind", () => {
  it("tells income, taxes, buys and sells apart", () => {
    expect(movementKind({ type: "INTEREST", movementType: "DEBIT" })).toBe("income");
    expect(movementKind({ type: "TAX", movementType: "DEBIT" })).toBe("tax");
    expect(movementKind({ type: "BUY", movementType: "CREDIT" })).toBe("buy");
    expect(movementKind({ type: "TRANSFER", movementType: "DEBIT" })).toBe("sell");
    expect(movementKind({ type: null, movementType: "CREDIT" })).toBe("buy");
  });
});

describe("monthlyHistory", () => {
  it("sums each month's movements", () => {
    const [row] = monthlyHistory({
      months: ["2026-11"],
      movements: [
        move("2026-11-04", "BUY", "CREDIT", 59533),
        move("2026-11-25", "INTEREST", "DEBIT", 1760),
        move("2026-11-10", "SELL", "DEBIT", 1000),
        move("2026-10-25", "INTEREST", "DEBIT", 2024),
      ],
      days: [],
    });
    expect(row).toMatchObject({ buys: 59533, sells: 1000, income: 1760, growth: null, endBalance: null });
  });

  it("measures growth from the last balance before the month, without the money put in or taken out", () => {
    const [dec] = monthlyHistory({
      months: ["2026-12"],
      movements: [move("2026-12-04", "BUY", "CREDIT", 50000), move("2026-12-10", "SELL", "DEBIT", 10000)],
      days: [
        { date: "2026-11-30", balance: 400000 },
        { date: "2026-12-15", balance: 441000 },
        { date: "2026-12-31", balance: 442000 },
      ],
    });
    expect(dec).toMatchObject({ growth: 2000, growthSince: null, endBalance: 442000 });
  });

  it("measures from the month's first balance when there is none before, counting only later movements", () => {
    const [nov] = monthlyHistory({
      months: ["2026-11"],
      movements: [move("2026-11-04", "BUY", "CREDIT", 50000), move("2026-11-25", "BUY", "CREDIT", 1000)],
      days: [
        { date: "2026-11-24", balance: 457000 },
        { date: "2026-11-25", balance: 458100 },
      ],
    });
    expect(nov).toMatchObject({ growth: 100, growthSince: "2026-11-24", endBalance: 458100 });
  });

  it("has no growth with a single balance", () => {
    const [nov] = monthlyHistory({ months: ["2026-11"], movements: [], days: [{ date: "2026-11-24", balance: 1 }] });
    expect(nov!.growth).toBeNull();
  });
});

const holding = (overrides: Partial<HoldingLike>): HoldingLike => ({
  id: "x",
  name: "x",
  type: "FIXED_INCOME",
  subtype: "CDB",
  status: "ACTIVE",
  issuer: "NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO",
  balance: 1000,
  investedAmount: null,
  dueDate: null,
  rate: 100,
  rateType: "CDI",
  ...overrides,
});

describe("diversification", () => {
  const holdings = [
    holding({ balance: 6000 }),
    holding({ balance: 2000, type: "EQUITY", subtype: "REAL_ESTATE_FUND", issuer: null, rateType: null, rate: null }),
    holding({ balance: 2000, type: "EQUITY", subtype: "STOCK", issuer: null, rateType: null, rate: null }),
    holding({ balance: 0 }),
  ];

  it("splits by class, leaving out empty holdings", () => {
    expect(diversification(holdings, "class").map((s) => [s.label, s.share])).toEqual([
      ["CDB", 0.6],
      ["FII", 0.2],
      ["Ações", 0.2],
    ]);
  });

  it("splits by issuer and by index", () => {
    expect(diversification(holdings, "issuer").map((s) => [s.label, s.count])).toEqual([
      ["NU FINANCEIRA S.A.", 1],
      ["Bolsa (B3)", 2],
    ]);
    expect(diversification(holdings, "index").map((s) => s.label)).toEqual(["CDI", "Renda variável"]);
  });
});

describe("incomeSince", () => {
  it("sums income per holding from a date", () => {
    const income = incomeSince(
      [move("2026-10-25", "INTEREST", "DEBIT", 2024), move("2025-10-25", "INTEREST", "DEBIT", 1000), move("2026-11-04", "BUY", "CREDIT", 9)],
      "2025-11-25",
    );
    expect(income).toEqual(new Map([["a", 2024]]));
  });
});

describe("investmentLabel", () => {
  it("drops the issuer's legal name and adds the rate", () => {
    expect(
      investmentLabel({
        name: "CDB - NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO, FINANCIAMENTO E INVESTIMENTO",
        rate: 115,
        rateType: "CDI",
      }),
    ).toBe("CDB 115% do CDI");
    expect(investmentLabel({ name: "LCA - BANCO ORIGINAL S/A", rate: 95.5, rateType: "CDI" })).toBe("LCA 95,5% do CDI");
    expect(investmentLabel({ name: "XPML11", rate: null, rateType: null })).toBe("XPML11");
  });
});
