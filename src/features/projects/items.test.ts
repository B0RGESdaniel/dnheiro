import { describe, expect, it } from "vitest";
import { itemTotals, reserveOnComplete, settlesItem } from "./items";

describe("itemTotals", () => {
  it("splits costs from income, taking what was paid over the estimate", () => {
    expect(
      itemTotals([
        { direction: "out", amount: 150000, paid: null },
        { direction: "out", amount: 80000, paid: { amount: 92000 } },
        { direction: "in", amount: 300000, paid: null },
      ]),
    ).toEqual({ expense: 242000, income: 300000 });
    expect(itemTotals([])).toEqual({ expense: 0, income: 0 });
  });
});

describe("settlesItem", () => {
  it("pairs costs with outflows and income with inflows", () => {
    expect(settlesItem("out", -100)).toBe(true);
    expect(settlesItem("out", 100)).toBe(false);
    expect(settlesItem("in", 100)).toBe(true);
    expect(settlesItem("in", -100)).toBe(false);
  });
});

describe("reserveOnComplete", () => {
  it("asks only when the reserve still holds money", () => {
    expect(reserveOnComplete(null)).toBe("none");
    expect(reserveOnComplete({ archived: true, balance: 5000 })).toBe("none");
    expect(reserveOnComplete({ archived: false, balance: 0 })).toBe("archive");
    expect(reserveOnComplete({ archived: false, balance: 80606 })).toBe("ask");
  });
});
