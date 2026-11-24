import { describe, expect, it } from "vitest";
import { dateFromFilename, inferBillDates } from "./bill-dates";

describe("dateFromFilename", () => {
  it.each([
    ["Fatura_2026-11-10.csv", "2026-11-10"],
    ["Nubank_2026-11-10.csv", "2026-11-10"],
    ["NU_478395428_01OUT2026_31OUT2026.csv", null],
    ["fatura-2026-02-30.csv", null],
  ])("%s → %s", (name, expected) => {
    expect(dateFromFilename(name)).toBe(expected);
  });
});

describe("inferBillDates", () => {
  const card = { closingDay: 3, dueDay: 10 };

  it("uses the filename date as due date, closing earlier the same month", () => {
    expect(inferBillDates({ ...card, filename: "Fatura_2026-11-10.csv", transactionDates: [] })).toEqual({
      dueDate: "2026-11-10",
      closeDate: "2026-11-03",
    });
  });

  it("snaps the filename date to the card's due day", () => {
    expect(inferBillDates({ ...card, filename: "Fatura_2026-11-09.csv", transactionDates: [] })?.dueDate).toBe(
      "2026-11-10",
    );
  });

  it("closes in the previous month when the closing day is after the due day", () => {
    expect(
      inferBillDates({ closingDay: 28, dueDay: 5, filename: "Fatura_2026-12-05.csv", transactionDates: [] }),
    ).toEqual({ dueDate: "2026-12-05", closeDate: "2026-11-28" });
  });

  it("clamps days to short months", () => {
    expect(
      inferBillDates({ closingDay: 31, dueDay: 7, filename: "Fatura_2026-03-07.csv", transactionDates: [] }),
    ).toEqual({ dueDate: "2026-03-07", closeDate: "2026-02-28" });
  });

  it("falls back to the latest transaction when the filename has no date", () => {
    expect(
      inferBillDates({ ...card, filename: "fatura.csv", transactionDates: ["2026-10-02", "2026-10-28", "2026-10-15"] }),
    ).toEqual({ closeDate: "2026-11-03", dueDate: "2026-11-10" });
  });

  it("keeps a purchase made on the closing day in that bill", () => {
    expect(inferBillDates({ ...card, filename: "fatura.csv", transactionDates: ["2026-11-03"] })).toEqual({
      closeDate: "2026-11-03",
      dueDate: "2026-11-10",
    });
  });

  it("returns null with nothing to go on", () => {
    expect(inferBillDates({ ...card, filename: "fatura.csv", transactionDates: [] })).toBeNull();
  });
});
