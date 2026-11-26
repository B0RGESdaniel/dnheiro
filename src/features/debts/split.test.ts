import { describe, expect, it } from "vitest";
import { defaultSettlement, expectedBack, maxSettlementInflow, rankSettlementCandidates, settlementWindow, splitKind } from "./split";

describe("expectedBack", () => {
  it("is everyone else's share when I'm included", () => {
    expect(expectedBack(30000, 3, true)).toBe(20000);
    expect(expectedBack(10000, 2, true)).toBe(5000);
  });

  it("rounds to the cent", () => {
    expect(expectedBack(10000, 3, true)).toBe(6667);
  });

  it("is the whole expense when I'm not included", () => {
    expect(expectedBack(10000, 4, false)).toBe(10000);
  });

  it("is nothing when I'm the only one", () => {
    expect(expectedBack(10000, 1, true)).toBe(0);
  });
});

describe("splitKind", () => {
  it("is a reimbursement when all of it came back", () => {
    expect(splitKind(10000, 10000)).toBe("reimbursement");
    expect(splitKind(10500, 10000)).toBe("reimbursement");
  });

  it("is a split otherwise", () => {
    expect(splitKind(5000, 10000)).toBe("split");
    expect(splitKind(0, 10000)).toBe("split");
  });
});

describe("settlementWindow", () => {
  it("goes from a week before to four months after", () => {
    expect(settlementWindow("2026-10-10")).toEqual({ from: "2026-10-03", to: "2027-02-07" });
  });
});

describe("rankSettlementCandidates", () => {
  const c = (id: string, date: string, extra: { linked?: boolean; reimbursement?: boolean } = {}) => ({
    id,
    date,
    amount: 1000,
    linked: extra.linked ?? false,
    reimbursement: extra.reimbursement ?? false,
  });

  it("puts linked, then reimbursements, then the closest first", () => {
    const ranked = rankSettlementCandidates("2026-10-10", [
      c("far", "2026-12-01"),
      c("near", "2026-10-11"),
      c("reimb", "2026-11-20", { reimbursement: true }),
      c("linked", "2027-01-01", { linked: true }),
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["linked", "reimb", "near", "far"]);
  });
});

describe("defaultSettlement", () => {
  it("is the whole inflow while it fits in what is owed", () => {
    expect(defaultSettlement(5000, 20000)).toBe(5000);
  });

  it("stops at what is owed: the rest is income", () => {
    expect(defaultSettlement(5000, 3000)).toBe(3000);
  });

  it("is nothing when nothing is owed", () => {
    expect(defaultSettlement(5000, 0)).toBe(0);
    expect(defaultSettlement(5000, -100)).toBe(0);
  });
});

describe("maxSettlementInflow", () => {
  it("allows up to R$ 50 above the expense", () => {
    expect(maxSettlementInflow(30000)).toBe(35000);
  });
});
