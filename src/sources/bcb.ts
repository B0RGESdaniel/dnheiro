import { parseDmy, type IsoDate } from "@/lib/dates";

/** SGS series 4389: CDI annualized (base 252), % a.a. Public, no key. */
const CDI_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json";

export type Cdi = { date: IsoDate; annualBp: number };

/** The SGS answer (`[{"data":"25/11/2026","valor":"13.65"}]`) into the latest CDI, in basis points. */
export function parseCdi(body: unknown): Cdi | null {
  if (!Array.isArray(body)) return null;
  const last: unknown = body[body.length - 1];
  if (typeof last !== "object" || last === null) return null;
  const { data, valor } = last as { data?: unknown; valor?: unknown };
  if (typeof data !== "string" || typeof valor !== "string") return null;
  const value = Number(valor);
  if (!Number.isFinite(value) || value <= 0 || value > 100) return null;
  try {
    return { date: parseDmy(data), annualBp: Math.round(value * 100) };
  } catch {
    return null;
  }
}

export async function fetchLatestCdi(): Promise<Cdi | null> {
  const response = await fetch(CDI_URL, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!response.ok) return null;
  return parseCdi(await response.json());
}
