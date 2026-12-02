import { describe, expect, it } from "vitest";
import { ANY_RECURRING, escapeLike, filtersToSearch, hasActiveFilters, OPEN_BILL, parseFilters, presetRange, UNCATEGORIZED } from "./filters";

const now = new Date("2026-11-24T15:00:00Z");
const ACCOUNT = "6abe3250-2c87-4186-af6b-aefa0bba2a68";

describe("parseFilters", () => {
  it("defaults to the current month in São Paulo", () => {
    expect(parseFilters({}, now)).toEqual({
      tab: "all",
      month: "2026-11",
      period: null,
      from: "2026-11-01",
      to: "2026-12-01",
      accountId: null,
      categoryId: null,
      projectId: null,
      kind: null,
      recurring: null,
      review: null,
      billId: null,
      q: "",
      page: 1,
    });
  });

  it("reads a month", () => {
    expect(parseFilters({ m: "2026-10" }, now)).toMatchObject({ month: "2026-10", from: "2026-10-01", to: "2026-11-01" });
  });

  it("reads an inclusive custom range", () => {
    expect(parseFilters({ from: "2026-10-05", to: "2026-10-20" }, now)).toMatchObject({
      month: null,
      from: "2026-10-05",
      to: "2026-10-21",
    });
  });

  it("falls back to the month for invalid or reversed ranges", () => {
    expect(parseFilters({ from: "2026-10-20", to: "2026-10-05" }, now).month).toBe("2026-11");
    expect(parseFilters({ from: "2026-02-30", to: "2026-03-01" }, now).month).toBe("2026-11");
    expect(parseFilters({ m: "2026-13" }, now).month).toBe("2026-11");
  });

  it("accepts uuids, the uncategorized marker, and sane pages only", () => {
    const f = parseFilters({ account: ACCOUNT, category: UNCATEGORIZED, project: ACCOUNT, page: "3", q: "  uber " }, now);
    expect(f).toMatchObject({ accountId: ACCOUNT, categoryId: UNCATEGORIZED, projectId: ACCOUNT, page: 3, q: "uber" });
    expect(parseFilters({ account: "x'; drop", category: "abc", project: "none", page: "-2" }, now)).toMatchObject({
      accountId: null,
      categoryId: null,
      projectId: null,
      page: 1,
    });
  });

  it("accepts known kinds only", () => {
    expect(parseFilters({ kind: "transfer" }, now).kind).toBe("transfer");
    expect(parseFilters({ kind: "other" }, now).kind).toBeNull();
  });

  it("accepts the open bill only with an account", () => {
    expect(parseFilters({ bill: OPEN_BILL, account: ACCOUNT }, now)).toMatchObject({ billId: OPEN_BILL, accountId: ACCOUNT });
    expect(parseFilters({ bill: OPEN_BILL }, now).billId).toBeNull();
  });

  it("reads a preset period; a custom range wins over it, and it wins over a month", () => {
    expect(parseFilters({ period: "this-year" }, now)).toMatchObject({ month: null, period: "this-year", from: "2026-01-01", to: "2027-01-01" });
    expect(parseFilters({ period: "this-year", m: "2026-10" }, now).period).toBe("this-year");
    expect(parseFilters({ period: "this-year", from: "2026-10-05", to: "2026-10-20" }, now)).toMatchObject({ period: null, from: "2026-10-05" });
    expect(parseFilters({ period: "last-week" }, now)).toMatchObject({ period: null, month: "2026-11" });
  });

  it("reads the review tab, also from the old review=1", () => {
    expect(parseFilters({ tab: "review" }, now).tab).toBe("review");
    expect(parseFilters({ review: "1" }, now)).toMatchObject({ tab: "review", review: null });
    expect(parseFilters({ tab: "other" }, now).tab).toBe("all");
  });

  it("reads the review status only in the all tab", () => {
    expect(parseFilters({ review: "pending" }, now).review).toBe("pending");
    expect(parseFilters({ review: "reviewed", tab: "review" }, now).review).toBeNull();
    expect(parseFilters({ review: "maybe" }, now).review).toBeNull();
  });

  it("reads a recurring item or any of them", () => {
    expect(parseFilters({ recurring: ANY_RECURRING }, now).recurring).toBe(ANY_RECURRING);
    expect(parseFilters({ recurring: ACCOUNT }, now).recurring).toBe(ACCOUNT);
    expect(parseFilters({ recurring: "x" }, now).recurring).toBeNull();
  });

  it("takes the first value of repeated params", () => {
    expect(parseFilters({ m: ["2026-09", "2026-10"] }, now).month).toBe("2026-09");
  });
});

describe("filtersToSearch", () => {
  it("round-trips through parseFilters", () => {
    for (const params of [
      { m: "2026-10", q: "uber", page: "2" },
      { m: "2026-10", kind: "expense" },
      { from: "2026-10-05", to: "2026-10-20", account: ACCOUNT, category: UNCATEGORIZED },
      { m: "2026-10", bill: ACCOUNT },
      { m: "2026-10", bill: OPEN_BILL, account: ACCOUNT },
      { m: "2026-10", project: ACCOUNT },
      { period: "last-3-months", recurring: ANY_RECURRING },
      { m: "2026-10", review: "reviewed", recurring: ACCOUNT },
      { tab: "review", account: ACCOUNT },
    ]) {
      const filters = parseFilters(params, now);
      const again = parseFilters(Object.fromEntries(new URLSearchParams(filtersToSearch(filters))), now);
      expect(again).toEqual(filters);
    }
  });

  it("applies overrides, e.g. to reset the page", () => {
    const filters = parseFilters({ m: "2026-10", page: "4" }, now);
    expect(filtersToSearch(filters, { page: 1 })).toBe("?m=2026-10");
  });
});

describe("presetRange", () => {
  it("covers this month and the two before it", () => {
    expect(presetRange("last-3-months", "2026-11")).toEqual({ from: "2026-09-01", to: "2026-12-01" });
    expect(presetRange("last-3-months", "2027-01")).toEqual({ from: "2026-11-01", to: "2027-02-01" });
  });

  it("covers this year and the last one", () => {
    expect(presetRange("this-year", "2027-01")).toEqual({ from: "2027-01-01", to: "2028-01-01" });
    expect(presetRange("last-year", "2027-01")).toEqual({ from: "2026-01-01", to: "2027-01-01" });
  });
});

describe("escapeLike", () => {
  it("escapes wildcards", () => {
    expect(escapeLike("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });
});

describe("filters round trip (bulk actions on all matching)", () => {
  it.each([
    { m: "2026-10", q: "ifood", category: "none" },
    { from: "2026-09-01", to: "2026-09-30", account: "0b6e2a4e-9c1a-4c55-8f0e-3f1d2c3b4a5d" },
    { bill: "0b6e2a4e-9c1a-4c55-8f0e-3f1d2c3b4a5d", page: "3" },
  ])("parses back the same filters, from page 1: %o", (params) => {
    const filters = parseFilters(params);
    const search = filtersToSearch(filters, { page: 1 });
    expect(parseFilters(Object.fromEntries(new URLSearchParams(search)))).toEqual({ ...filters, page: 1 });
  });
});

describe("hasActiveFilters", () => {
  it("is off for any period alone", () => {
    expect(hasActiveFilters(parseFilters({ m: "2026-10" }, now))).toBe(false);
    expect(hasActiveFilters(parseFilters({ page: "3" }, now))).toBe(false);
    expect(hasActiveFilters(parseFilters({ period: "this-year" }, now))).toBe(false);
    expect(hasActiveFilters(parseFilters({ from: "2026-10-05", to: "2026-10-20" }, now))).toBe(false);
  });

  it("is on for any filter", () => {
    expect(hasActiveFilters(parseFilters({ q: "uber" }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ account: ACCOUNT }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ category: UNCATEGORIZED }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ kind: "income" }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ recurring: ANY_RECURRING }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ review: "pending" }, now))).toBe(true);
  });
});
