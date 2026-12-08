import { describe, expect, it } from "vitest";
import { activeInstallmentPlans, installmentProgress, installmentsByCycle, type InstallmentTransaction } from "./installments";

const inst = (
  date: string,
  installmentNumber: number,
  installmentTotal: number,
  amount: number,
  overrides: Partial<InstallmentTransaction> = {},
): InstallmentTransaction => ({
  accountId: "c6-card",
  date,
  amount,
  description: "MERCADOLIVRE*GGJJK OSASCO BRA",
  normalizedDescription: "MERCADOLIVRE*GGJJK OSASCO BRA",
  categoryId: null,
  installmentNumber,
  installmentTotal,
  billed: true,
  ...overrides,
});

const TODAY = "2026-11-24";

describe("activeInstallmentPlans", () => {
  it("derives what is left from the latest installment seen", () => {
    const [plan, ...rest] = activeInstallmentPlans([inst("2026-11-17", 1, 4, -14588, { billed: false })], TODAY);
    expect(rest).toEqual([]);
    expect(plan).toMatchObject({
      total: 4,
      lastNumber: 1,
      amount: 14588,
      purchaseDate: "2026-11-17",
      lastBilled: false,
      remainingAmount: 3 * 14588,
      upcoming: [
        { number: 2, date: "2026-12-17" },
        { number: 3, date: "2027-01-17" },
        { number: 4, date: "2027-02-17" },
      ],
    });
  });

  it("groups a purchase's installments and keeps two purchases at the same store apart", () => {
    const desc = { description: "PAYPAL *TROUBLES", normalizedDescription: "PAYPAL *TROUBLES" };
    const plans = activeInstallmentPlans(
      [
        inst("2026-10-15", 1, 4, -3351, desc),
        inst("2026-11-15", 2, 4, -3349, { ...desc, billed: false }),
        inst("2026-08-03", 1, 3, -4534, desc),
        inst("2026-09-03", 2, 3, -4533, desc),
        inst("2026-10-03", 3, 3, -4533, desc),
      ],
      TODAY,
    );
    expect(plans.map((p) => [p.purchaseDate, p.lastNumber, p.total, p.amount])).toEqual([["2026-10-15", 2, 4, 3349]]);
  });

  it("drops finished purchases and ones whose next installment never came", () => {
    expect(
      activeInstallmentPlans(
        [inst("2026-10-30", 12, 12, -52991), inst("2026-08-21", 4, 5, -8210, { normalizedDescription: "NETSHOES" })],
        TODAY,
      ),
    ).toEqual([]);
  });

  it("still expects a next installment that is only a bit late", () => {
    expect(activeInstallmentPlans([inst("2026-09-30", 2, 3, -1000)], TODAY)).toHaveLength(1);
  });

  it("sorts by what is left to pay, biggest first", () => {
    const plans = activeInstallmentPlans(
      [inst("2026-11-12", 4, 12, -516, { normalizedDescription: "KIWIFY" }), inst("2026-11-08", 2, 8, -19256)],
      TODAY,
    );
    expect(plans.map((p) => p.remainingAmount)).toEqual([6 * 19256, 8 * 516]);
  });
});

describe("installmentsByCycle", () => {
  it("puts the next installment on the open bill only when the latest is already billed", () => {
    const upcoming = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 2, date: "" }));
    expect(
      installmentsByCycle(
        [
          { amount: 100, lastBilled: true, upcoming: upcoming(2) },
          { amount: 10, lastBilled: false, upcoming: upcoming(5) },
        ],
        4,
      ),
    ).toEqual([100, 110, 10, 10]);
  });
});

describe("installmentProgress", () => {
  it("sums the month's installments, the paid ones and the remaining ones", () => {
    const plans = [
      { amount: 10000, lastNumber: 3, remainingAmount: 30000 },
      { amount: 5000, lastNumber: 1, remainingAmount: 5000 },
    ];
    expect(installmentProgress(plans)).toEqual({ monthly: 15000, paid: 35000, remaining: 35000 });
  });

  it("is zero without plans", () => {
    expect(installmentProgress([])).toEqual({ monthly: 0, paid: 0, remaining: 0 });
  });
});
