import { describe, expect, it } from "vitest";
import { hasBearerToken } from "./bearer";

const secret = "s3cr3t-value-with-enough-length";

describe("hasBearerToken", () => {
  it("accepts the right token", () => {
    expect(hasBearerToken(`Bearer ${secret}`, secret)).toBe(true);
  });

  it.each([null, "", secret, `Bearer ${secret}x`, `Bearer`, `bearer ${secret}`, `Basic ${secret}`])(
    "rejects %j",
    (header) => {
      expect(hasBearerToken(header, secret)).toBe(false);
    },
  );

  it("rejects everything when no secret is configured", () => {
    expect(hasBearerToken("Bearer ", "")).toBe(false);
    expect(hasBearerToken("Bearer x", "")).toBe(false);
  });
});
