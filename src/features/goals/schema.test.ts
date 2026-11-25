import { describe, expect, it } from "vitest";
import { goalInputSchema } from "./schema";

const id = "2b1c8c7e-6f6a-4c1e-9f3a-1d2e3f4a5b6c";

describe("goalInputSchema", () => {
  it("parses the monthly amount from a pt-BR money string into cents", () => {
    expect(goalInputSchema.parse({ categoryId: id, kind: "cap", amount: " 1.200,50 " })).toEqual({
      categoryId: id,
      kind: "cap",
      amount: 120050,
    });
  });

  it.each(["", "0", "-10", "abc", "1,234"])("rejects amount %j", (amount) => {
    expect(goalInputSchema.safeParse({ categoryId: id, kind: "target", amount }).success).toBe(false);
  });

  it("requires a category and a known kind", () => {
    expect(goalInputSchema.safeParse({ categoryId: "", kind: "cap", amount: "10" }).success).toBe(false);
    expect(goalInputSchema.safeParse({ categoryId: id, kind: "max", amount: "10" }).success).toBe(false);
  });
});
