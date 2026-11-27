import { describe, expect, it } from "vitest";
import { cardShares, projectCash, remainingSpending, type CashCard } from "./cash";

describe("cardShares", () => {
  it("gives each card its part of all variable outflows", () => {
    const shares = cardShares([
      { accountId: "nubank", credit: true, outflow: 6000 },
      { accountId: "itau", credit: false, outflow: 2000 },
      { accountId: "xp", credit: true, outflow: 2000 },
    ]);
    expect(shares.get("nubank")).toBeCloseTo(0.6);
    expect(shares.get("xp")).toBeCloseTo(0.2);
    expect(shares.has("itau")).toBe(false);
  });

  it("is empty with no spending", () => {
    expect(cardShares([{ accountId: "nubank", credit: true, outflow: 0 }]).size).toBe(0);
  });
});

describe("remainingSpending", () => {
  it("spends each line at its daily pace, within what is left of it", () => {
    const spent = new Map<string | null, number>([
      ["food", 45000],
      ["fun", 90000],
    ]);
    const lines = [
      { categoryId: "food", amount: 50000 },
      { categoryId: "fun", amount: 40000 },
      { categoryId: null, amount: 30000 },
    ];
    // A tenth of the month left: food has only 50,00 of room, fun none, uncategorized its pace.
    expect(remainingSpending(lines, spent, 0.1)).toBe(5000 + 0 + 3000);
  });
});

const card = (over: Partial<CashCard> = {}): CashCard => ({
  id: "nubank",
  name: "Nubank",
  color: "#8b5cf6",
  share: 0,
  bills: [],
  unpaid: [],
  ...over,
});

describe("projectCash", () => {
  it("chains each month from the previous end balance", () => {
    const months = projectCash({
      today: "2026-11-26",
      startBalance: 100000,
      months: [
        { month: "2026-11", income: 0, variable: 0, plannedOut: 20000 },
        { month: "2026-12", income: 500000, variable: 300000, plannedOut: 0 },
      ],
      cards: [],
      committed: [
        { date: "2026-11-28", amount: 10000 },
        { date: "2026-12-05", amount: 50000 },
      ],
    });
    expect(months.map((m) => [m.startBalance, m.outflow, m.endBalance])).toEqual([
      [100000, 30000, 70000],
      [70000, 350000, 220000],
    ]);
  });

  it("moves the card's share of the spending to the bill's due date", () => {
    // Closes on the 5th, due on the 12th. December's spending: days 1–5 on the bill due in
    // December, 6–31 on January's.
    const [nov, dec, jan] = projectCash({
      today: "2026-11-30",
      startBalance: 0,
      months: [
        { month: "2026-11", income: 0, variable: 0, plannedOut: 0 },
        { month: "2026-12", income: 0, variable: 310000, plannedOut: 0 },
        { month: "2027-01", income: 0, variable: 0, plannedOut: 0 },
      ],
      cards: [
        card({
          share: 0.5,
          bills: [
            { cycle: { close: "2026-12-05", due: "2026-12-12" }, parts: { open: 40000, installments: 10000, fixed: 0 }, total: 50000 },
            { cycle: { close: "2027-01-05", due: "2027-01-12" }, parts: { open: 0, installments: 10000, fixed: 2000 }, total: 12000 },
          ],
          unpaid: [{ dueDate: "2026-11-20", owed: 30000 }],
        }),
      ],
      committed: [],
    });
    // A late closed bill is due today.
    expect(nov!.bills).toMatchObject([{ total: 30000, closed: true, due: "2026-11-30" }]);
    // Half of December's 3.100,00 is on the card: 50,00 a day.
    expect(dec!.bills).toMatchObject([{ parts: { estimated: 25000 }, total: 75000 }]);
    // The other half leaves checking in December.
    expect(dec!.outflow).toBe(75000 + 155000);
    expect(jan!.bills).toMatchObject([{ parts: { estimated: 130000 }, total: 142000 }]);
  });

  it("spreads the current month's spending over the days still ahead", () => {
    const [nov] = projectCash({
      today: "2026-11-26",
      startBalance: 0,
      months: [{ month: "2026-11", income: 0, variable: 40000, plannedOut: 0 }],
      cards: [
        card({
          share: 1,
          bills: [
            { cycle: { close: "2026-11-28", due: "2026-11-30" }, parts: { open: 0, installments: 0, fixed: 0 }, total: 0 },
          ],
        }),
      ],
      committed: [],
    });
    // 27 and 28 of the 4 days left (27–30) fall in the cycle.
    expect(nov!.bills).toMatchObject([{ parts: { estimated: 20000 } }]);
  });
});
