import { describe, expect, it } from "vitest";
import { forecastCardBills, projectCashFlow, type ProjectionInput, type ProjectionRecurring } from "./projection";

const accounts: ProjectionInput["accounts"] = [
  { id: "c6", name: "C6 corrente", color: "#111111", type: "checking" },
  { id: "nu-card", name: "Cartão Nubank", color: "#8b5cf6", type: "credit" },
];

const fixed = (overrides: Partial<ProjectionRecurring>): ProjectionRecurring => ({
  name: "Aluguel",
  expectedAmount: 200000,
  accountId: "c6",
  cadence: "monthly",
  day: 10,
  month: null,
  windowDays: 2,
  startDate: "2026-01-01",
  endedAt: null,
  settledPeriods: new Set(),
  ...overrides,
});

const project = (overrides: Partial<ProjectionInput>) =>
  projectCashFlow({ today: "2026-11-24", horizonDays: 30, accounts, cards: [], recurring: [], installments: [], ...overrides });

const rows = (p: ReturnType<typeof projectCashFlow>) => p.events.map((e) => [e.date, e.label, e.amount, e.late]);

describe("projectCashFlow", () => {
  it("projects the open periods of checking-side fixed expenses", () => {
    const p = project({ recurring: [fixed({ settledPeriods: new Set(["2026-11"]) })] });
    expect(p.end).toBe("2026-12-24");
    expect(rows(p)).toEqual([["2026-12-10", "Aluguel", -200000, false]]);
    expect(p.events[0]!.account).toEqual({ id: "c6", name: "C6 corrente", color: "#111111" });
  });

  it("carries a recurring item's category, and none on bills", () => {
    const p = project({ recurring: [fixed({ categoryName: "Moradia", categoryColor: "#34d3c0" }), fixed({ name: "Sem" })] });
    expect(p.events.map((e) => [e.label, e.category])).toContainEqual([expect.any(String), { name: "Moradia", color: "#34d3c0" }]);
    expect(p.events.filter((e) => e.label === "Sem").every((e) => e.category === undefined)).toBe(true);
  });

  it("puts a late current period on today", () => {
    const p = project({ recurring: [fixed({})] });
    expect(rows(p)).toEqual([
      ["2026-11-24", "Aluguel", -200000, true],
      ["2026-12-10", "Aluguel", -200000, false],
    ]);
  });

  it("takes the biggest outflow first on the same day", () => {
    const p = project({ recurring: [fixed({ name: "Luz", expectedAmount: 10000 }), fixed({})] });
    expect(p.events.slice(0, 2).map((e) => e.label)).toEqual(["Aluguel", "Luz"]);
  });

  it("keeps last month's period while still in its window, and skips older misses", () => {
    const p = project({ today: "2026-12-01", recurring: [fixed({ day: 30 }), fixed({ name: "Velha", day: 3 })] });
    expect(rows(p).map(([date, label, , late]) => [date, label, late])).toEqual([
      ["2026-12-01", "Aluguel", true],
      ["2026-12-03", "Velha", false],
      ["2026-12-30", "Aluguel", false],
    ]);
  });

  it("respects start and end dates, and yearly items", () => {
    const p = project({
      horizonDays: 90,
      recurring: [
        fixed({ name: "Encerrada", endedAt: "2026-12-01", settledPeriods: new Set(["2026-11"]) }),
        fixed({ name: "Nova", startDate: "2027-01-15", day: 10 }),
        // Missed in January: Revisão asks about it; only next year's is forecast.
        fixed({ name: "IPVA", cadence: "yearly", month: 1, day: 20, expectedAmount: 150000 }),
      ],
    });
    expect(rows(p).map(([date, label]) => [date, label])).toEqual([
      ["2027-01-20", "IPVA"],
      ["2027-02-10", "Nova"],
    ]);
  });

  it("projects bills: overdue ones today, the open one at its due date, fixed card items in their cycle", () => {
    const p = project({
      horizonDays: 90,
      cards: [
        {
          id: "nu-card",
          closingDay: 3,
          dueDay: 10,
          openAmount: 50000,
          expectedClose: "2026-12-03",
          unpaid: [{ dueDate: "2026-11-10", owed: 30000 }],
        },
      ],
      recurring: [
        fixed({ name: "Netflix", accountId: "nu-card", day: 8, expectedAmount: 5590, settledPeriods: new Set(["2026-11"]) }),
      ],
    });
    expect(p.events.map((e) => [e.date, e.kind, e.amount, e.late])).toEqual([
      ["2026-11-24", "bill", -30000, true],
      ["2026-12-10", "open-bill", -50000, false],
      ["2027-01-10", "future-bill", -5590, false],
      ["2027-02-10", "future-bill", -5590, false],
    ]);
    expect(p.events.every((e) => e.label === "Fatura Cartão Nubank")).toBe(true);
  });

  it("adds remaining installments to the bills they fall on, with each bill's parts", () => {
    const upcoming = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 2, date: "" }));
    const p = project({
      horizonDays: 60,
      cards: [{ id: "nu-card", closingDay: 3, dueDay: 10, openAmount: 50000, expectedClose: "2026-12-03", unpaid: [] }],
      recurring: [fixed({ name: "Netflix", accountId: "nu-card", day: 8, expectedAmount: 5590, settledPeriods: new Set(["2026-11"]) })],
      installments: [
        { accountId: "nu-card", amount: 14588, lastBilled: false, upcoming: upcoming(3) },
        { accountId: "nu-card", amount: 1000, lastBilled: true, upcoming: upcoming(1) },
        { accountId: "c6", amount: 99999, lastBilled: true, upcoming: upcoming(1) },
      ],
    });
    expect(p.events.map((e) => [e.date, e.amount, e.parts])).toEqual([
      ["2026-12-10", -51000, { open: 50000, installments: 1000, fixed: 0 }],
      ["2027-01-10", -20178, { open: 0, installments: 14588, fixed: 5590 }],
    ]);
  });

  it("adds fixed card items due before closing to the open bill, and skips empty bills", () => {
    const p = project({
      cards: [{ id: "nu-card", closingDay: 3, dueDay: 10, openAmount: 0, expectedClose: "2026-12-03", unpaid: [] }],
      recurring: [fixed({ name: "Spotify", accountId: "nu-card", day: 1, expectedAmount: 2190, settledPeriods: new Set(["2026-11"]) })],
    });
    expect(p.events.map((e) => [e.date, e.kind, e.amount])).toEqual([["2026-12-10", "open-bill", -2190]]);
  });
});

describe("forecastCardBills", () => {
  it("lists every cycle until the date, empty ones included", () => {
    const card = { id: "nu-card", closingDay: 3, dueDay: 10, openAmount: 50000, expectedClose: "2026-12-03" };
    const bills = forecastCardBills(
      card,
      {
        today: "2026-11-24",
        recurring: [
          fixed({ name: "Netflix", accountId: "nu-card", day: 8, expectedAmount: 5590, settledPeriods: new Set(["2026-11"]), endedAt: "2026-12-31" }),
        ],
        installments: [{ accountId: "nu-card", amount: 1000, lastBilled: true, upcoming: [{ number: 2, date: "" }] }],
      },
      "2027-02-28",
    );
    expect(bills.map((b) => [b.cycle.due, b.total, b.parts])).toEqual([
      ["2026-12-10", 51000, { open: 50000, installments: 1000, fixed: 0 }],
      ["2027-01-10", 5590, { open: 0, installments: 0, fixed: 5590 }],
      ["2027-02-10", 0, { open: 0, installments: 0, fixed: 0 }],
    ]);
  });
});
