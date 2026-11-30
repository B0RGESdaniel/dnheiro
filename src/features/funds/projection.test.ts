import { describe, expect, it } from "vitest";
import { extendCapacities, fundLever, projectFunds, type ProjectedFund } from "./projection";

const trip: ProjectedFund = { id: "trip", targetAmount: 500000, targetMonth: "2027-06", monthlyAmount: 0, balance: 50282, contributed: 0 };
const backpack: ProjectedFund = { id: "backpack", targetAmount: 2500000, targetMonth: "2028-06", monthlyAmount: 0, balance: 80769, contributed: 0 };
const emergency: ProjectedFund = { id: "emergency", targetAmount: 1000000, targetMonth: null, monthlyAmount: 50000, balance: 51619, contributed: 0 };

/** Months from Dec/2026 with the same capacity. */
const months = (count: number, capacity: number) => extendCapacities([{ month: "2026-12", capacity }], count, capacity);

describe("projectFunds", () => {
  it("with room for every pace, a deadline fund arrives on its deadline", () => {
    const { arrival, months: out } = projectFunds([trip], months(12, 500000));
    expect(arrival.get("trip")).toBe("2027-06");
    // Nothing asked after it arrives: the capacity stays as slack.
    expect(out[7]!.allocation.get("trip")).toBe(0);
    expect(out[7]!.slack).toBe(500000);
  });

  it("short of capacity, the first fund in the order is protected and the next one slips", () => {
    const { arrival } = projectFunds([trip, backpack], months(36, 100000));
    expect(arrival.get("trip")).toBe("2027-06");
    expect(arrival.get("backpack")! > "2028-06").toBe(true);
  });

  it("the order decides who waits", () => {
    const first = projectFunds([backpack, trip], months(36, 100000));
    expect(first.arrival.get("trip")! > "2027-06").toBe(true);
  });

  it("a late deadline fund keeps asking for what is missing until it gets there", () => {
    const { arrival } = projectFunds([trip], months(12, 40000));
    // 4.497,18 missing at R$ 400/month: 12 months, past the deadline.
    expect(arrival.get("trip")).toBe("2027-11");
  });

  it("once a fund arrives, the next one in line gets its share", () => {
    const { months: out } = projectFunds([trip, emergency], months(10, 80000));
    const june = out.find((m) => m.month === "2027-06")!;
    const july = out.find((m) => m.month === "2027-07")!;
    expect(july.allocation.get("trip")).toBe(0);
    expect(july.allocation.get("emergency")).toBeGreaterThan(june.allocation.get("emergency")!);
  });

  it("a fund without a deadline takes its monthly amount and arrives when the balance gets there", () => {
    const { arrival } = projectFunds([emergency], months(24, 100000));
    // 9.483,81 missing at R$ 500/month: 19 months from Dec/2026.
    expect(arrival.get("emergency")).toBe("2028-06");
  });

  it("negative capacity gives nothing to anyone", () => {
    const { months: out, arrival } = projectFunds([trip, emergency], months(3, -20000));
    expect(out.every((m) => [...m.allocation.values()].every((v) => v === 0))).toBe(true);
    expect(arrival.get("trip")).toBeNull();
  });

  it("the first month counts what was already deposited when it is more than the share", () => {
    const deposited = { ...trip, balance: 150282, contributed: 100000 };
    const { months: out } = projectFunds([deposited], months(1, 0));
    expect(out[0]!.balances.get("trip")).toBe(150282);
  });

  it("spending less (more capacity) brings the arrival forward", () => {
    const tight = projectFunds([trip, backpack], months(36, 100000)).arrival.get("backpack")!;
    const loose = projectFunds([trip, backpack], months(36, 150000)).arrival.get("backpack")!;
    expect(loose < tight).toBe(true);
  });
});

describe("extendCapacities", () => {
  it("fills the months after the list with the steady capacity, not the last month's", () => {
    const out = extendCapacities(
      [
        { month: "2027-10", capacity: 90000 },
        // November has the 13th: it must not repeat.
        { month: "2027-11", capacity: 300000 },
      ],
      4,
      90000,
    );
    expect(out).toEqual([
      { month: "2027-10", capacity: 90000 },
      { month: "2027-11", capacity: 300000 },
      { month: "2027-12", capacity: 90000 },
      { month: "2028-01", capacity: 90000 },
    ]);
  });
});

describe("fundLever", () => {
  it("is 0 when the fund already gets there on time", () => {
    expect(fundLever([trip], months(12, 500000), "trip")).toBe(0);
  });

  it("is how much more each month it takes to arrive by the deadline, in R$ 10", () => {
    const lever = fundLever([trip], months(12, 40000), "trip")!;
    // 4.497,18 over the 7 months Dec–Jun is 642,46/month: R$ 400 + 250 (rounded up to R$ 10).
    expect(lever).toBe(25000);
    const { arrival } = projectFunds(
      [trip],
      months(12, 40000).map((m) => ({ ...m, capacity: m.capacity + lever })),
    );
    expect(arrival.get("trip")! <= "2027-06").toBe(true);
  });

  it("counts the funds ahead in line", () => {
    const alone = fundLever([backpack], months(24, 100000), "backpack")!;
    const behind = fundLever([trip, backpack], months(24, 100000), "backpack")!;
    expect(behind).toBeGreaterThan(alone);
  });

  it("is null for a fund without a deadline", () => {
    expect(fundLever([emergency], months(12, 100000), "emergency")).toBeNull();
  });
});
