import { describe, expect, it } from "vitest";
import { normalizeDescription } from "./normalize";

describe("normalizeDescription", () => {
  it.each([
    ["Planos Átomos", "PLANOS ATOMOS"],
    ["PAYPAL      *TROUBLES", "PAYPAL *TROUBLES"],
    ["  Compra no débito - RAIA3326 ", "COMPRA NO DEBITO - RAIA3326"],
    ["MAGAZINE LUIZA PARC 3/10", "MAGAZINE LUIZA"],
    ["MAGAZINE LUIZA PARCELA 03/10", "MAGAZINE LUIZA"],
    ["Loja X PARC. 3 DE 10", "LOJA X"],
    ["Amazon - Parcela 2/10", "AMAZON"],
    ["NETSHOES 3/10", "NETSHOES"],
    [
      "Transferência enviada pelo Pix - FULANO DE TAL - •••.123.456-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 1 Conta: 1-1",
      "TRANSFERENCIA ENVIADA PELO PIX - FULANO DE TAL",
    ],
    [
      "Transferência enviada pelo Pix - C6 BANK - 31.872.495/0001-72 - BCO C6 S.A. (0336) Agência: 1 Conta: 1-2",
      "TRANSFERENCIA ENVIADA PELO PIX - C6 BANK",
    ],
    [
      "Transferência enviada pelo Pix - Fulana Silva (Transferência enviada)",
      "TRANSFERENCIA ENVIADA PELO PIX - FULANA SILVA (TRANSFERENCIA ENVIADA)",
    ],
  ])("%j → %j", (input, expected) => {
    expect(normalizeDescription(input)).toBe(expected);
  });

  it("keeps dates and codes that are not installments", () => {
    expect(normalizeDescription("99NEGOCIA 02NOV 13H17M")).toBe("99NEGOCIA 02NOV 13H17M");
    expect(normalizeDescription("APPLE.COM/BILL")).toBe("APPLE.COM/BILL");
  });
});
