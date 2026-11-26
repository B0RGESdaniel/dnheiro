import { describe, expect, it } from "vitest";
import { assignToCharges, chargeEntries, totalExpected } from "./charges";

const item = {
  id: "claude",
  name: "Claude",
  charges: [
    { id: "price", expectedAmount: 11576 },
    { id: "tax", expectedAmount: 405 },
  ],
  occurrences: [
    { chargeId: "price", period: "2026-11" },
    { chargeId: "price", period: "2026-10" },
    { chargeId: "tax", period: "2026-10" },
  ],
};

describe("chargeEntries", () => {
  it("settles each charge's periods on its own, plus the skipped ones", () => {
    const [price, tax] = chargeEntries(item, ["2026-09"]);
    expect(price).toMatchObject({ id: "claude", name: "Claude", chargeId: "price", expectedAmount: 11576 });
    expect([...price!.settledPeriods].sort()).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect([...tax!.settledPeriods].sort()).toEqual(["2026-09", "2026-10"]);
    expect(price).not.toHaveProperty("charges");
    expect(price).not.toHaveProperty("occurrences");
  });
});

describe("totalExpected", () => {
  it("sums the charges", () => {
    expect(totalExpected(item.charges)).toBe(11981);
  });
});

describe("assignToCharges", () => {
  const charges = [{ expectedAmount: 11576 }, { expectedAmount: 405 }];

  it("pairs each period's occurrences with the closest charge", () => {
    expect(
      assignToCharges(
        [
          { id: "a", period: "2026-10", amount: -404 },
          { id: "b", period: "2026-10", amount: -11532 },
          { id: "c", period: "2026-11", amount: -11574 },
        ],
        charges,
      )?.sort((x, y) => x.id.localeCompare(y.id)),
    ).toEqual([
      { id: "a", period: "2026-10", charge: 1 },
      { id: "b", period: "2026-10", charge: 0 },
      { id: "c", period: "2026-11", charge: 0 },
    ]);
  });

  it("refuses a period with more occurrences than charges", () => {
    const three = ["a", "b", "c"].map((id) => ({ id, period: "2026-11", amount: -405 }));
    expect(assignToCharges(three, charges)).toBeNull();
  });
});
