import { describe, expect, it } from "vitest";
import { closingFunds, closingSurprises, showClosing } from "./closing";

describe("showClosing", () => {
  it("shows through the 7th while not dismissed", () => {
    expect(showClosing("2026-12-01", "2026-11", undefined)).toBe(true);
    expect(showClosing("2026-12-07", "2026-11", "2026-10")).toBe(true);
    expect(showClosing("2026-12-08", "2026-11", undefined)).toBe(false);
  });

  it("hides once the month was dismissed", () => {
    expect(showClosing("2026-12-02", "2026-11", "2026-11")).toBe(false);
  });
});

describe("closingSurprises", () => {
  const cat = (name: string, spent: number, cap: number | null, average: number, parentId: string | null = null) => ({
    categoryId: name,
    parentId,
    name,
    color: "#000",
    spent,
    cap,
    average,
  });

  it("lists categories past the cap, the biggest excess first, then those far above their average", () => {
    const result = closingSurprises([
      cat("Uber", 31165, 30000, 20927, "transport"),
      cat("Alimentação", 72827, 70000, 96346),
      cat("Transporte", 34073, 50000, 39723),
      cat("Viagem", 28280, null, 11927),
      cat("Lazer", 29672, null, 35115),
    ]);
    expect(result.map((s) => [s.name, s.kind])).toEqual([
      ["Alimentação", "over-cap"],
      ["Uber", "over-cap"],
      ["Viagem", "above-average"],
    ]);
    expect(result[0]).toMatchObject({ over: 2827, cap: 70000 });
  });

  it("skips small excesses, subcategories and categories with no history", () => {
    expect(
      closingSurprises([cat("Educação", 2590, null, 863), cat("Padaria", 30000, null, 10000, "food"), cat("Nova", 50000, null, 0)]),
    ).toEqual([]);
  });

  it("keeps at most three, the biggest excess over the average first", () => {
    const result = closingSurprises([
      cat("A", 40000, null, 10000),
      cat("B", 20000, null, 9000),
      cat("C", 60000, null, 20000),
      cat("D", 16408, null, 7052),
    ]);
    expect(result.map((s) => s.name)).toEqual(["C", "A", "B"]);
  });
});

describe("closingFunds", () => {
  it("keeps funds that moved or were asked, with what the deadline lacked", () => {
    const result = closingFunds([
      { id: "inv", name: "Investimentos", color: "#000", deposited: 49320, asked: 0 },
      { id: "trip", name: "Viagem", color: "#000", deposited: 50000, asked: 62465 },
      { id: "emerg", name: "Emergência", color: "#000", deposited: 0, asked: 0 },
      { id: "backpack", name: "Mochilão", color: "#000", deposited: 80247, asked: 74974 },
    ]);
    expect(result.map((f) => [f.name, f.short])).toEqual([
      ["Viagem", 12465],
      ["Mochilão", 0],
      ["Investimentos", 0],
    ]);
  });
});
