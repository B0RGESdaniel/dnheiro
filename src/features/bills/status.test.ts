import { describe, expect, it } from "vitest";
import { billStatus, paymentWindow } from "./status";

const bill = { closeDate: "2026-11-03", totalAmount: 315878, paidAmount: 0 };

describe("billStatus", () => {
  it("is open before closing and closed after", () => {
    expect(billStatus(bill, "2026-11-02")).toBe("open");
    expect(billStatus(bill, "2026-11-03")).toBe("closed");
  });

  it("is partial or paid depending on linked payments", () => {
    expect(billStatus({ ...bill, paidAmount: 100000 }, "2026-11-20")).toBe("partial");
    expect(billStatus({ ...bill, paidAmount: 315878 }, "2026-11-20")).toBe("paid");
    expect(billStatus({ ...bill, paidAmount: 400000 }, "2026-11-20")).toBe("paid");
  });

  it("counts a bill with nothing owed as paid", () => {
    expect(billStatus({ ...bill, totalAmount: 0 }, "2026-11-20")).toBe("paid");
    expect(billStatus({ ...bill, totalAmount: -5000 }, "2026-11-20")).toBe("paid");
  });
});

describe("paymentWindow", () => {
  it("spans from a month before closing to a week after due", () => {
    expect(paymentWindow({ closeDate: "2026-11-03", dueDate: "2026-11-10" })).toEqual({
      from: "2026-10-03",
      to: "2026-11-17",
    });
  });
});
