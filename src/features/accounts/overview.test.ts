import { describe, expect, it } from "vitest";
import { cardHeadline, cardToPay, nextOnDayOfMonth } from "./overview";

describe("nextOnDayOfMonth", () => {
  it.each([
    ["2026-11-24", 4, "2026-12-04"],
    ["2026-11-04", 4, "2026-11-04"],
    ["2026-11-03", 4, "2026-11-04"],
    ["2026-12-20", 4, "2027-01-04"],
    ["2027-02-01", 31, "2027-02-28"],
  ])("%s, day %d → %s", (today, day, expected) => {
    expect(nextOnDayOfMonth(today, day)).toBe(expected);
  });
});

describe("card bills", () => {
  const card = { closingDay: 3, dueDay: 10, expectedClose: "2026-12-03", openAmount: 12000 };
  const closed = { id: "b1", dueDate: "2026-12-10", owed: 50000, overdue: false };

  it("adds the open bill to what the closed ones still owe", () => {
    expect(cardToPay({ openAmount: 12000, unpaid: [closed, { ...closed, id: "b2", owed: 1000 }] })).toBe(63000);
  });

  it("shows the first closed bill still owed", () => {
    expect(cardHeadline({ ...card, unpaid: [closed] }, "2026-12-02")).toEqual({ amount: 50000, due: "2026-12-10", status: "closed" });
    expect(cardHeadline({ ...card, unpaid: [{ ...closed, overdue: true }] }, "2026-12-12")).toEqual({ amount: 50000, due: "2026-12-10", status: "overdue" });
  });

  it("falls back to the open bill, due after its expected close", () => {
    expect(cardHeadline({ ...card, unpaid: [] }, "2026-12-02")).toEqual({ amount: 12000, due: "2026-12-10", status: "open" });
    expect(cardHeadline({ ...card, closingDay: null, unpaid: [] }, "2026-12-02")).toEqual({ amount: 12000, due: null, status: "open" });
  });
});
