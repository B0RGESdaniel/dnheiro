import { describe, expect, it } from "vitest";
import type { CategoryMonth } from "./month";
import { allocate, suggestRebalance } from "./rebalance";

const cat = (id: string, spent: number, budget: number | null): CategoryMonth => ({
  id,
  name: id,
  color: "#000",
  groupId: null,
  net: -spent,
  spent,
  budget: budget === null ? null : { amount: budget, source: "default", defaultAmount: null },
  left: budget === null ? null : budget - spent,
});

const R = (reais: number) => reais * 100;
const total = (lines: { budget: number; suggested: number }[]) => lines.reduce((s, l) => s + l.suggested - l.budget, 0);
const byId = (lines: ReturnType<typeof suggestRebalance>) => Object.fromEntries(lines.map((l) => [l.categoryId, l.suggested]));

describe("allocate", () => {
  it("splits whole reais by largest remainder", () => {
    expect(allocate(R(425), [R(180), R(350), R(190)], [R(180), R(350), R(190)])).toEqual([R(106), R(207), R(112)]);
  });

  it("never passes a cap", () => {
    expect(allocate(R(10), [1, 1], [R(2), R(100)])).toEqual([R(2), R(8)]);
  });

  it("falls back to cents when whole reais don't fit", () => {
    expect(allocate(R(3), [1, 1], [150, 150])).toEqual([150, 150]);
  });
});

describe("suggestRebalance", () => {
  it("does nothing without overspending", () => {
    expect(suggestRebalance([cat("a", R(100), R(200)), cat("b", R(50), R(50))])).toEqual([]);
  });

  it("covers the overspending from the room, keeping the total", () => {
    const lines = suggestRebalance([
      cat("mercado", R(1780), R(1500)),
      cat("restaurantes", R(745), R(600)),
      cat("transporte", R(220), R(400)),
      cat("lazer", R(150), R(500)),
      cat("casa", R(610), R(800)),
      cat("assinaturas", R(200), R(200)),
    ]);
    expect(byId(lines)).toEqual({ mercado: R(1780), restaurantes: R(745), transporte: R(294), lazer: R(293), casa: R(688) });
    expect(lines.map((l) => l.categoryId).slice(0, 2)).toEqual(["mercado", "restaurantes"]);
    expect(total(lines)).toBe(0);
  });

  it("raises to the spending in whole reais", () => {
    const lines = suggestRebalance([cat("a", 10050, R(100)), cat("b", 0, R(100))]);
    expect(byId(lines)).toEqual({ a: R(101), b: R(99) });
  });

  it("shares the room by excess when it is not enough", () => {
    const lines = suggestRebalance([cat("a", R(400), R(100)), cat("b", R(200), R(100)), cat("c", R(80), R(100))]);
    expect(byId(lines)).toEqual({ a: R(115), b: R(105), c: R(80) });
    expect(total(lines)).toBe(0);
  });

  it("counts a refund-negative category's whole budget as room", () => {
    const lines = suggestRebalance([cat("a", R(150), R(100)), cat("b", -R(20), R(30))]);
    expect(byId(lines)).toEqual({ a: R(130), b: 0 });
  });

  it("ignores categories without a budget", () => {
    const lines = suggestRebalance([cat("a", R(150), R(100)), cat("b", R(500), null), cat("c", 0, R(100))]);
    expect(byId(lines)).toEqual({ a: R(150), c: R(50) });
  });
});
