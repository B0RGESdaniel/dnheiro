import { describe, expect, it } from "vitest";
import {
  allocation,
  growthSeries,
  incomeSince,
  institutionLabel,
  liquidityBucket,
  liquidityOf,
  monthlyHistory,
  movementKind,
  yieldOf,
  type LiquidityInput,
  type Movement,
} from "./investments";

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

describe("allocation", () => {
  it("splits by label, biggest first, leaving out empty items", () => {
    const items = [
      { label: "Diária", balance: 6000 },
      { label: "D+2", balance: 2000 },
      { label: "D+2", balance: 2000 },
      { label: "No vencimento", balance: 0 },
    ];
    expect(allocation(items).map((s) => [s.label, s.share, s.count])).toEqual([
      ["Diária", 0.6, 1],
      ["D+2", 0.4, 2],
    ]);
  });
});

describe("liquidityBucket", () => {
  it("groups grace periods and names the unknown", () => {
    expect(liquidityBucket("Carência até 03/11/2028")).toBe("Carência");
    expect(liquidityBucket("D+30")).toBe("D+30");
    expect(liquidityBucket(null)).toBe("Sem informação");
  });
});

describe("yieldOf", () => {
  it("is the balance less what was put in, when known", () => {
    expect(yieldOf({ balance: 59920, investedAmount: 59533 })).toBe(387);
    expect(yieldOf({ balance: 198550, investedAmount: null })).toBeNull();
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

describe("liquidityOf", () => {
  const h = (overrides: Partial<LiquidityInput>): LiquidityInput => ({
    type: "FIXED_INCOME",
    dueDate: "2028-11-03",
    withdrawable: null,
    gracePeriodDate: null,
    liquidityOverride: null,
    ...overrides,
  });
  const today = "2026-11-26";

  it("derives it from the type and what can be withdrawn", () => {
    expect(liquidityOf(h({ type: "EQUITY", dueDate: null }), today)).toBe("D+2");
    expect(liquidityOf(h({ withdrawable: 59769 }), today)).toBe("Diária");
    expect(liquidityOf(h({ withdrawable: 0 }), today)).toBe("No vencimento");
    expect(liquidityOf(h({ withdrawable: 59769, gracePeriodDate: "2026-12-03" }), today)).toBe("Carência até 03/12/2026");
    expect(liquidityOf(h({ withdrawable: 59769, gracePeriodDate: "2026-11-01" }), today)).toBe("Diária");
  });

  it("is unknown without data, and the user's value wins", () => {
    expect(liquidityOf(h({}), today)).toBeNull();
    expect(liquidityOf(h({ type: "MUTUAL_FUND" }), today)).toBeNull();
    expect(liquidityOf(h({ type: "EQUITY", liquidityOverride: "D+30" }), today)).toBe("D+30");
  });
});

describe("growthSeries", () => {
  const days = [
    { date: "2026-11-25", balance: 10000 },
    { date: "2026-12-20", balance: 10600 },
  ];

  it("measures growth from the first balance and rebuilds the months before it", () => {
    const series = growthSeries({
      months: ["2026-12", "2026-11", "2026-10", "2026-09"],
      movements: [
        move("2026-10-05", "BUY", "CREDIT", 3000),
        move("2026-11-10", "BUY", "CREDIT", 2000),
        move("2026-11-15", "SELL", "DEBIT", 500),
        move("2026-12-01", "BUY", "CREDIT", 400),
        move("2026-11-20", "INTEREST", "DEBIT", 99),
      ],
      days,
    });
    expect(series).toEqual([
      // Before the first movement: nothing to rebuild from.
      { month: "2026-10", total: 8500, contributed: 8500, growth: 0, rebuilt: true },
      { month: "2026-11", total: 10000, contributed: 10000, growth: 0, rebuilt: false },
      { month: "2026-12", total: 10600, contributed: 10400, growth: 200, rebuilt: false },
    ]);
  });

  it("is empty without a recorded balance", () => {
    expect(growthSeries({ months: ["2026-11"], movements: [move("2026-11-10", "BUY", "CREDIT", 1)], days: [] })).toEqual([]);
  });
});

describe("institutionLabel", () => {
  it("prefers the institution, falls back to the issuer, both shortened", () => {
    expect(institutionLabel({ institution: "XP INVESTIMENTOS CCTVM S.A.", issuer: null })).toBe("XP INVESTIMENTOS CCTVM S.A.");
    expect(institutionLabel({ institution: null, issuer: "NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO" })).toBe("NU FINANCEIRA S.A.");
    expect(institutionLabel({ institution: null, issuer: null })).toBeNull();
  });
});
