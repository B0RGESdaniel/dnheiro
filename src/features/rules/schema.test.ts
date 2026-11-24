import { describe, expect, it } from "vitest";
import { ruleInputSchema } from "./schema";

const base = { matchType: "contains", pattern: "uber", categoryId: "00000000-0000-4000-8000-000000000001", priority: "0" };

describe("ruleInputSchema", () => {
  it("accepts a valid rule and coerces priority", () => {
    expect(ruleInputSchema.parse({ ...base, priority: "10" })).toMatchObject({ pattern: "uber", priority: 10 });
  });

  it("reports an invalid regex on the pattern field", () => {
    const result = ruleInputSchema.safeParse({ ...base, matchType: "regex", pattern: "([" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["pattern"]);
  });

  it.each([{ pattern: "   " }, { categoryId: "nope" }, { priority: "1.5" }, { priority: "5000" }])(
    "rejects %j",
    (override) => {
      expect(ruleInputSchema.safeParse({ ...base, ...override }).success).toBe(false);
    },
  );
});
