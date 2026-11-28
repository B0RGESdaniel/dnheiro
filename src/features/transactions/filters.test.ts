import { describe, expect, it } from "vitest";
import { escapeLike, filtersToSearch, hasActiveFilters, OPEN_BILL, parseFilters, UNCATEGORIZED } from "./filters";

const now = new Date("2026-11-24T15:00:00Z");
const ACCOUNT = "6abe3250-2c87-4186-af6b-aefa0bba2a68";

describe("parseFilters", () => {
  it("defaults to the current month in São Paulo", () => {
    expect(parseFilters({}, now)).toEqual({
      month: "2026-11",
      from: "2026-11-01",
      to: "2026-12-01",
      accountId: null,
      categoryId: null,
      projectId: null,
      kind: null,
      billId: null,
      review: false,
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
      { m: "2026-10", review: "1", category: UNCATEGORIZED },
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
  it("is off when only browsing a month", () => {
    expect(hasActiveFilters(parseFilters({ m: "2026-10" }, now))).toBe(false);
    expect(hasActiveFilters(parseFilters({ page: "3" }, now))).toBe(false);
  });

  it("is on for any filter or a custom range", () => {
    expect(hasActiveFilters(parseFilters({ q: "uber" }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ account: ACCOUNT }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ category: UNCATEGORIZED }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ kind: "income" }, now))).toBe(true);
    expect(hasActiveFilters(parseFilters({ from: "2026-10-05", to: "2026-10-20" }, now))).toBe(true);
  });
});
