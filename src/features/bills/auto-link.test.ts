import { describe, expect, it } from "vitest";
import { matchBillPayments } from "./auto-link";

const bill = (id: string, closeDate: string, dueDate: string, totalAmount: number) => ({
  id,
  closeDate,
  dueDate,
  totalAmount,
});
const pay = (id: string, date: string, amount: number) => ({ id, date, amount });

describe("matchBillPayments", () => {
  it("links the exact-amount payment inside the window", () => {
    expect(
      matchBillPayments([bill("b1", "2026-10-03", "2026-10-10", 271544)], [pay("p1", "2026-10-03", -271544)]),
    ).toEqual([{ billId: "b1", transactionId: "p1" }]);
  });

  it("ignores other amounts and payments outside the window", () => {
    const bills = [bill("b1", "2026-10-03", "2026-10-10", 271544)];
    expect(matchBillPayments(bills, [pay("p1", "2026-10-03", -271545)])).toEqual([]);
    expect(matchBillPayments(bills, [pay("p1", "2026-09-29", -271544)])).toEqual([]); // 4 days before close
    expect(matchBillPayments(bills, [pay("p1", "2026-10-18", -271544)])).toEqual([]); // 8 days after due
    expect(matchBillPayments(bills, [pay("p1", "2026-09-30", -271544)])).toHaveLength(1); // 3 days before
    expect(matchBillPayments(bills, [pay("p1", "2026-10-17", -271544)])).toHaveLength(1); // 7 days after
  });

  it("keeps recurring same-value bills apart (each payment used once, earliest bill first)", () => {
    const links = matchBillPayments(
      [bill("oct", "2026-10-03", "2026-10-13", 1290), bill("sep", "2026-09-03", "2026-09-10", 1290)],
      [pay("p-oct", "2026-10-03", -1290), pay("p-sep", "2026-09-03", -1290)],
    );
    expect(links).toEqual([
      { billId: "sep", transactionId: "p-sep" },
      { billId: "oct", transactionId: "p-oct" },
    ]);
  });

  it("skips bills with nothing owed", () => {
    expect(matchBillPayments([bill("b", "2026-10-03", "2026-10-10", 0)], [pay("p", "2026-10-03", 0)])).toEqual([]);
  });
});
