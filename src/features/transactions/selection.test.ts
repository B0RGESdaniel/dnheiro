import { describe, expect, it } from "vitest";
import { emptySelection, togglePage, toggleRow, type Selection } from "./selection";

const ids = ["a", "b", "c", "d", "e"];
const sorted = (s: Selection) => [...s.ids].sort();

describe("toggleRow", () => {
  it("toggles a single row and makes it the anchor", () => {
    const s = toggleRow(emptySelection, ids, "b", false);
    expect(sorted(s)).toEqual(["b"]);
    expect(s.anchor).toBe("b");
    expect(sorted(toggleRow(s, ids, "b", false))).toEqual([]);
  });

  it("selects the range from the anchor with shift, in either direction", () => {
    const s = toggleRow(emptySelection, ids, "d", false);
    expect(sorted(toggleRow(s, ids, "b", true))).toEqual(["b", "c", "d"]);
  });

  it("clears the range when the clicked row was selected", () => {
    let s: Selection = { ids: new Set(ids), anchor: null };
    s = toggleRow(s, ids, "a", false); // deselects a, anchor a
    expect(sorted(toggleRow(s, ids, "c", true))).toEqual(["d", "e"]);
  });

  it("falls back to a single toggle without an anchor on the page", () => {
    expect(sorted(toggleRow({ ids: new Set(), anchor: "zz" }, ids, "c", true))).toEqual(["c"]);
  });
});

describe("togglePage", () => {
  it("selects every visible row, then clears", () => {
    const s = togglePage(toggleRow(emptySelection, ids, "a", false), ids);
    expect(sorted(s)).toEqual(ids);
    expect(sorted(togglePage(s, ids))).toEqual([]);
  });
});
