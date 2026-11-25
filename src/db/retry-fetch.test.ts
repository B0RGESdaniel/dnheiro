import { describe, expect, it } from "vitest";
import { isReadOnlyBody } from "./retry-fetch";

const body = (value: unknown) => JSON.stringify(value);

describe("isReadOnlyBody", () => {
  it("accepts a select and a batch of selects", () => {
    expect(isReadOnlyBody(body({ query: 'select "id" from "debts"', params: [] }))).toBe(true);
    expect(isReadOnlyBody(body({ queries: [{ query: "SELECT 1", params: [] }, { query: " select 2", params: [] }] }))).toBe(true);
  });

  it("rejects writes, batches with a write, CTEs and anything unparseable", () => {
    expect(isReadOnlyBody(body({ query: 'insert into "debts" values ($1)', params: [1] }))).toBe(false);
    expect(isReadOnlyBody(body({ queries: [{ query: "select 1" }, { query: 'delete from "debts"' }] }))).toBe(false);
    expect(isReadOnlyBody(body({ query: 'with x as (delete from "debts" returning *) select * from x' }))).toBe(false);
    expect(isReadOnlyBody(body({ queries: [] }))).toBe(false);
    expect(isReadOnlyBody("not json")).toBe(false);
    expect(isReadOnlyBody(undefined)).toBe(false);
  });
});
