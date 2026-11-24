import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assignExternalIds } from "../external-id";
import { CsvFormatError, OfxFormatError, parseStatementFile } from "./index";
import { parseCsv } from "./csv";
import { readCsv } from "./csv-reader";
import { parseOfx } from "./ofx";

function fixture(name: string): Uint8Array {
  return readFileSync(join(__dirname, "__fixtures__", name));
}

const amounts = (file: { transactions: { amount: number }[] }) => file.transactions.map((t) => t.amount);

describe("readCsv", () => {
  it("handles quotes, escaped quotes and delimiters inside quotes", () => {
    expect(readCsv('a,"b,c","d ""e"""\n1,2,3', ",")).toEqual([
      ["a", "b,c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });

  it("skips blank lines", () => {
    expect(readCsv("a;b\n\n1;2\n", ";")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("C6 statement CSV", () => {
  const file = parseStatementFile(fixture("c6-statement.csv"));

  it("detects bank and kind past the preamble and BOM", () => {
    expect(file).toMatchObject({ format: "csv", bank: "c6", kind: "statement" });
    expect(file.transactions).toHaveLength(7);
  });

  it("combines Entrada/Saída into a signed amount", () => {
    expect(amounts(file)).toEqual([150000, -9990, -3000, 3000, -3000, 3000, -1250]);
  });

  it("uses Data Lançamento and Título", () => {
    expect(file.transactions[1]).toEqual({
      externalId: null,
      date: "2026-10-03",
      amount: -9990,
      description: "ACADEMIA EXEMPLO",
      installment: null,
    });
    expect(file.transactions[6]?.description).toBe("PADARIA, CAFE E CIA");
  });

  it("keeps duplicated rows apart once ids are assigned", () => {
    const ids = assignExternalIds(file.transactions).map((t) => t.externalId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("C6 bill CSV", () => {
  const file = parseStatementFile(fixture("c6-bill.csv"));

  it("detects a C6 bill", () => {
    expect(file).toMatchObject({ bank: "c6", kind: "bill" });
    expect(file.transactions).toHaveLength(8);
  });

  it("flips signs: purchases negative, payments and refunds positive", () => {
    expect(amounts(file)).toEqual([-52991, -19256, 271544, 5000, -11532, -404, -2496, -2496]);
  });

  it("moves installments to the month they fall in", () => {
    expect(file.transactions[0]).toMatchObject({
      date: "2026-10-30",
      description: "LOJA CELULAR",
      installment: { number: 12, total: 12 },
    });
    expect(file.transactions[1]).toMatchObject({ date: "2026-10-08", installment: { number: 1, total: 8 } });
    expect(file.transactions[2]?.installment).toBeNull();
  });

  it("assigns unique ids to identical rides on the same day", () => {
    const ids = assignExternalIds(file.transactions).map((t) => t.externalId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("Nubank statement CSV", () => {
  const file = parseStatementFile(fixture("nubank-statement.csv"));

  it("detects a Nubank statement", () => {
    expect(file).toMatchObject({ bank: "nubank", kind: "statement" });
    expect(amounts(file)).toEqual([300000, -271544, -1290, -350, 350, -575]);
  });

  it("uses the Identificador, keeping a reversal apart from its purchase", () => {
    const [purchase, reversal] = file.transactions.slice(3, 5);
    expect(purchase?.externalId).toBe("nu:00000000-0000-4000-8000-000000000004:D");
    expect(reversal?.externalId).toBe("nu:00000000-0000-4000-8000-000000000004:C");
  });
});

describe("Nubank bill CSV", () => {
  const file = parseStatementFile(fixture("nubank-bill.csv"));

  it("detects a Nubank bill and parses comma decimals", () => {
    expect(file).toMatchObject({ bank: "nubank", kind: "bill" });
    expect(amounts(file)).toEqual([-1290, -105000, 1290]);
  });

  it("reads installments from the title", () => {
    expect(file.transactions[1]).toMatchObject({
      date: "2026-10-15",
      installment: { number: 3, total: 4 },
    });
  });
});

describe("CSV errors", () => {
  it("rejects unknown layouts", () => {
    expect(() => parseCsv("foo,bar\n1,2\n")).toThrow(CsvFormatError);
  });

  it("reports the offending row", () => {
    expect(() => parseCsv("date,title,amount\n2026-13-01,X,\"1,00\"\n")).toThrow(/Linha 1/);
  });
});

describe("OFX", () => {
  it("parses SGML OFX 1.x in Windows-1252", () => {
    const file = parseStatementFile(fixture("statement-sgml.ofx"));
    expect(file).toMatchObject({ format: "ofx", kind: "statement" });
    expect(file.transactions).toEqual([
      {
        externalId: "202610030001",
        date: "2026-10-03",
        amount: -1290,
        description: "Compra cartão - PADARIA SÃO JOSÉ",
        installment: null,
      },
      { externalId: null, date: "2026-10-05", amount: 150000, description: "Salário", installment: null },
    ]);
  });

  it("parses XML OFX 2.x credit card statements as bills", () => {
    const file = parseStatementFile(fixture("bill-xml.ofx"));
    expect(file.kind).toBe("bill");
    expect(file.transactions.map((t) => [t.externalId, t.amount, t.description])).toEqual([
      ["cc-1", -2496, "UBER & CO"],
      ["cc-2", 271544, "Pagamento recebido"],
    ]);
  });

  it("rejects transactions missing required fields", () => {
    expect(() => parseOfx("<OFX><STMTTRN><TRNAMT>1.00</STMTTRN></OFX>")).toThrow(OfxFormatError);
  });
});
