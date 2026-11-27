import { describe, expect, it } from "vitest";
import {
  cleanDescription,
  mapBill,
  mapInvestment,
  mapInvestmentMovement,
  mapTransaction,
  pluggyDate,
  toCents,
  type PluggyInvestmentLike,
  type PluggyTransactionLike,
} from "./map";

const tx = (overrides: Partial<PluggyTransactionLike> = {}): PluggyTransactionLike => ({
  id: "abc",
  date: "2026-11-21T09:58:57.000Z",
  description: "Ifd*Ifood Club",
  amount: 12.9,
  status: "POSTED",
  creditCardMetadata: null,
  ...overrides,
});

describe("toCents", () => {
  it.each([
    [12.9, 1290],
    [12.9048, 1290],
    [-2715.44, -271544],
    [0.1 + 0.2, 30],
    [3158.78, 315878],
  ])("%d → %d", (input, expected) => {
    expect(toCents(input)).toBe(expected);
  });
});

describe("pluggyDate", () => {
  it("converts timestamps to the São Paulo day", () => {
    expect(pluggyDate("2026-11-21T01:57:57.000Z")).toBe("2026-11-20");
    expect(pluggyDate(new Date("2026-11-21T17:29:55Z"))).toBe("2026-11-21");
  });

  it("keeps bare dates (midnight UTC) as they are", () => {
    expect(pluggyDate("2026-11-09T00:00:00.000Z")).toBe("2026-11-09");
  });

  it("rejects garbage", () => {
    expect(() => pluggyDate("nope")).toThrow();
  });
});

describe("cleanDescription", () => {
  it("turns Pluggy's separator into a dash and collapses spaces", () => {
    expect(cleanDescription("Transferência enviada pelo Pix|FULANO DE TAL")).toBe(
      "Transferência enviada pelo Pix - FULANO DE TAL",
    );
    expect(cleanDescription("POSTODE                NITEROI    BR")).toBe("POSTODE NITEROI BR");
    expect(cleanDescription("A||B| ")).toBe("A - B");
  });
});

describe("mapTransaction", () => {
  it("flags pending transactions", () => {
    expect(mapTransaction(tx({ status: "PENDING" }), "credit").isPending).toBe(true);
    expect(mapTransaction(tx({ status: "POSTED" }), "credit").isPending).toBe(false);
    expect(mapTransaction(tx({ status: undefined }), "credit").isPending).toBe(false);
  });

  it("keeps checking signs and prefixes the id", () => {
    expect(mapTransaction(tx({ amount: -16, date: "2026-11-21T01:57:57.000Z" }), "checking")).toEqual({
      externalId: "pluggy:abc",
      date: "2026-11-20",
      amount: -1600,
      description: "Ifd*Ifood Club",
      installment: null,
      externalBillId: null,
      isPending: false,
    });
  });

  it("flips card signs: purchases negative, payments positive", () => {
    expect(mapTransaction(tx({ amount: 12.9 }), "credit").amount).toBe(-1290);
    expect(mapTransaction(tx({ amount: -12.9, description: "Pagamento recebido" }), "credit").amount).toBe(1290);
  });

  it("dates installments as purchase date + (n - 1) months and links the bill", () => {
    const mapped = mapTransaction(
      tx({
        amount: 145.88,
        creditCardMetadata: {
          installmentNumber: 3,
          totalInstallments: 8,
          purchaseDate: "2026-08-17T00:00:00.000Z",
          billId: "bill-1",
        },
      }),
      "credit",
    );
    expect(mapped).toMatchObject({
      date: "2026-10-17",
      installment: { number: 3, total: 8 },
      externalBillId: "pluggy:bill-1",
    });
  });

  it("treats a single installment as a regular purchase", () => {
    const mapped = mapTransaction(tx({ creditCardMetadata: { installmentNumber: 1, totalInstallments: 1 } }), "credit");
    expect(mapped.installment).toBeNull();
  });
});

describe("mapBill", () => {
  it("maps dates and rounds the total", () => {
    expect(
      mapBill({
        id: "b1",
        dueDate: "2026-11-09T00:00:00.000Z",
        billClosingDate: "2026-11-02T00:00:00.000Z",
        totalAmount: 12.9048,
      }),
    ).toEqual({ externalId: "pluggy:b1", dueDate: "2026-11-09", closeDate: "2026-11-02", totalAmount: 1290 });
  });

  it("assumes closing a week before due when missing", () => {
    expect(mapBill({ id: "b2", dueDate: "2026-11-09T00:00:00.000Z", billClosingDate: null, totalAmount: 1 }).closeDate).toBe(
      "2026-11-02",
    );
  });
});

describe("mapInvestment", () => {
  const inv = (overrides: Partial<PluggyInvestmentLike> = {}): PluggyInvestmentLike => ({
    id: "inv1",
    name: "CDB - NU FINANCEIRA  S.A. ",
    type: "FIXED_INCOME",
    subtype: "CDB",
    status: "ACTIVE",
    issuer: null,
    balance: 597.69,
    amount: 599.87,
    amountOriginal: 595.33,
    dueDate: "2027-11-03T00:00:00.000Z",
    rate: 115,
    rateType: "CDI",
    ...overrides,
  });

  it("maps amounts to cents and the due date to a calendar day", () => {
    expect(mapInvestment(inv())).toEqual({
      externalId: "pluggy:inv1",
      name: "CDB - NU FINANCEIRA S.A.",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      issuer: null,
      institution: null,
      balance: 59769,
      withdrawable: null,
      grossAmount: 59987,
      investedAmount: 59533,
      dueDate: "2027-11-03",
      gracePeriodDate: null,
      rate: 115,
      rateType: "CDI",
    });
  });

  it("keeps missing optional values null (equities)", () => {
    const mapped = mapInvestment(
      inv({ name: "VALE3", type: "EQUITY", subtype: "STOCK", amountOriginal: null, dueDate: null, rate: null, rateType: null }),
    );
    expect(mapped).toMatchObject({ investedAmount: null, dueDate: null, rate: null, rateType: null });
  });

  it("maps the institution, the withdrawable amount and the grace period", () => {
    const mapped = mapInvestment(
      inv({ institution: { name: " NU PAGAMENTOS S.A. " }, amountWithdrawal: 597.69, gracePeriodDate: "2026-12-03T00:00:00.000Z" }),
    );
    expect(mapped).toMatchObject({ institution: "NU PAGAMENTOS S.A.", withdrawable: 59769, gracePeriodDate: "2026-12-03" });
  });
});

describe("mapInvestmentMovement", () => {
  const move = {
    id: "m1",
    type: "SELL",
    movementType: "DEBIT",
    amount: 1008.08,
    netAmount: 1005.54,
    date: "2026-01-09T12:00:00.000Z",
    description: " Resgate ",
  };

  it("keeps the net amount in positive cents, on the São Paulo day", () => {
    expect(mapInvestmentMovement(move, "pluggy:inv1")).toEqual({
      externalId: "pluggy:m1",
      investmentExternalId: "pluggy:inv1",
      date: "2026-01-09",
      type: "SELL",
      movementType: "DEBIT",
      amount: 100554,
      description: "Resgate",
    });
  });

  it("falls back to the amount, and skips movements without one", () => {
    expect(mapInvestmentMovement({ ...move, netAmount: null }, "x")?.amount).toBe(100808);
    expect(mapInvestmentMovement({ ...move, netAmount: null, amount: null }, "x")).toBeNull();
  });
});
