import { describe, expect, it } from "vitest";
import { countQueries, summarizeBurst } from "./query-log";

describe("summarizeBurst", () => {
  it("counts parallel requests as one step", () => {
    const burst = summarizeBurst([
      { start: 0, end: 130, queries: 1 },
      { start: 2, end: 140, queries: 1 },
      { start: 3, end: 135, queries: 3 },
    ]);
    expect(burst).toEqual({ requests: 3, queries: 5, depth: 1, wallMs: 140 });
  });

  it("chains a request sent after another answered", () => {
    // a → b → d, with c beside a: depth 3.
    const burst = summarizeBurst([
      { start: 300, end: 430, queries: 1 }, // d
      { start: 0, end: 130, queries: 1 }, // a
      { start: 5, end: 280, queries: 1 }, // c
      { start: 140, end: 270, queries: 1 }, // b
    ]);
    expect(burst.depth).toBe(3);
    expect(burst.wallMs).toBe(430);
  });

  it("is empty for no requests", () => {
    expect(summarizeBurst([])).toEqual({ requests: 0, queries: 0, depth: 0, wallMs: 0 });
  });
});

describe("countQueries", () => {
  it("counts a batch and a single query", () => {
    expect(countQueries(JSON.stringify({ queries: [{ query: "select 1" }, { query: "select 2" }] }))).toBe(2);
    expect(countQueries(JSON.stringify({ query: "select 1" }))).toBe(1);
    expect(countQueries(undefined)).toBe(1);
  });
});
