import { describe, expect, it } from "vitest";
import { forecastCardBills, projectCashFlow, type ProjectionInput, type ProjectionRecurring } from "./projection";

const accounts: ProjectionInput["accounts"] = [
  { id: "c6", name: "C6 corrente", color: "#111111", type: "checking" },
  { id: "nu-card", name: "Cartão Nubank", color: "#8b5cf6", type: "credit" },
];

const fixed = (overrides: Partial<ProjectionRecurring>): ProjectionRecurring => ({
  name: "Aluguel",
  direction: "out",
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
  projectCashFlow({ today: "2026-11-24", horizonDays: 30, startBalance: 100000, accounts, cards: [], recurring: [], installments: [], debts: [], paychecks: [], ...overrides });

const rows = (p: ReturnType<typeof projectCashFlow>) => p.events.map((e) => [e.date, e.label, e.amount, e.balance, e.late]);

describe("projectCashFlow", () => {
  it("projects the open periods of checking-side fixed expenses, with the running balance", () => {
    const p = project({ startBalance: 300000, recurring: [fixed({ settledPeriods: new Set(["2026-11"]) })] });
    expect(p.end).toBe("2026-12-24");
    expect(rows(p)).toEqual([["2026-12-10", "Aluguel", -200000, 100000, false]]);
    expect(p.events[0]!.account).toEqual({ id: "c6", name: "C6 corrente", color: "#111111" });
    expect(p).toMatchObject({ committed: 200000, free: 100000, shortfall: null });
    expect(p.days).toHaveLength(31);
    expect(p.days.find((d) => d.date === "2026-12-09")!.balance).toBe(300000);
    expect(p.days.at(-1)).toEqual({ date: "2026-12-24", balance: 100000 });
  });

  it("adds the paychecks still to come, after the same day's outflows", () => {
    const p = project({
      startBalance: 100000,
      recurring: [fixed({ day: 1, settledPeriods: new Set(["2026-11"]) })],
      paychecks: [
        { date: "2026-12-01", amount: 373786, label: "Salário" },
        { date: "2027-01-01", amount: 386868, label: "Salário" },
      ],
    });
    expect(rows(p)).toEqual([
      ["2026-12-01", "Aluguel", -200000, -100000, false],
      ["2026-12-01", "Salário", 373786, 273786, false],
    ]);
    expect(p).toMatchObject({ committed: 200000, free: 273786, shortfall: "2026-12-01" });
  });

  it("leaves recurring income out: the payroll gives the paychecks", () => {
    const salary = fixed({ name: "Salário", direction: "in", expectedAmount: 500000, day: 5 });
    const p = project({
      recurring: [salary, { ...salary, accountId: "nu-card" }],
      cards: [{ id: "nu-card", closingDay: 3, dueDay: 10, openAmount: 1000, expectedClose: "2026-12-03", unpaid: [] }],
    });
    expect(p.events.map((e) => [e.kind, e.amount])).toEqual([["open-bill", -1000]]);
  });

  it("puts a late current period on today and finds when the balance runs out", () => {
    const p = project({ recurring: [fixed({})] });
    expect(rows(p)).toEqual([
      ["2026-11-24", "Aluguel", -200000, -100000, true],
      ["2026-12-10", "Aluguel", -200000, -300000, false],
    ]);
    expect(p).toMatchObject({ committed: 400000, free: -300000, shortfall: "2026-11-24" });
  });

  it("takes the biggest outflow first on the same day", () => {
    const p = project({ recurring: [fixed({ name: "Luz", expectedAmount: 10000 }), fixed({})] });
    expect(p.events.slice(0, 2).map((e) => e.label)).toEqual(["Aluguel", "Luz"]);
  });

  it("keeps last month's period while still in its window, and skips older misses", () => {
    const p = project({ today: "2026-12-01", recurring: [fixed({ day: 30 }), fixed({ name: "Velha", day: 3 })] });
    expect(rows(p).map(([date, label, , , late]) => [date, label, late])).toEqual([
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
        // Missed in January: the Inbox asks about it; only next year's is forecast.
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
  it("lists every cycle until the date, empty ones included, leaving fixed income out", () => {
    const card = { id: "nu-card", closingDay: 3, dueDay: 10, openAmount: 50000, expectedClose: "2026-12-03" };
    const bills = forecastCardBills(
      card,
      {
        today: "2026-11-24",
        recurring: [
          fixed({ name: "Netflix", accountId: "nu-card", day: 8, expectedAmount: 5590, settledPeriods: new Set(["2026-11"]), endedAt: "2026-12-31" }),
          fixed({ name: "Estorno", direction: "in", accountId: "nu-card", day: 8, expectedAmount: 999 }),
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

describe("projectCashFlow debts", () => {
  it("projects what I owe on its due date, and reports receivables and undated debts apart", () => {
    const p = project({
      debts: [
        { name: "Pix pro João", direction: "out", dueDate: "2026-12-01", remaining: 30000 },
        { name: "Conta do bar", direction: "out", dueDate: "2026-11-20", remaining: 5000 }, // late: today
        { name: "Empréstimo", direction: "out", dueDate: "2027-02-01", remaining: 90000 }, // past the horizon
        { name: "Sem data", direction: "out", dueDate: null, remaining: 7000 },
        { name: "Fulano me deve", direction: "in", dueDate: "2026-12-10", remaining: 12000 },
        { name: "Ciclano me deve", direction: "in", dueDate: null, remaining: 4000 },
      ],
    });
    expect(rows(p)).toEqual([
      ["2026-11-24", "Conta do bar", -5000, 95000, true],
      ["2026-12-01", "Pix pro João", -30000, 65000, false],
    ]);
    expect(p.events.every((e) => e.kind === "debt")).toBe(true);
    expect(p).toMatchObject({ committed: 35000, receivable: 12000, undatedPayable: 7000 });
  });
});
