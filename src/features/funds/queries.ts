import "server-only";
import { asc, desc, not } from "drizzle-orm";
import { db } from "@/db";
import { investments, reserves } from "@/db/schema";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { unconfirmedHoldings } from "./funds";

export type FundOption = { id: string; name: string; color: string };

export type PendingHolding = {
  id: string;
  name: string;
  institution: string | null;
  balance: number;
  fundId: string | null;
  firstSeen: IsoDate;
};

/** Funds to pick from, the default (Investimentos) first. */
export async function listFundOptions(): Promise<FundOption[]> {
  return db
    .select({ id: reserves.id, name: reserves.name, color: reserves.color })
    .from(reserves)
    .where(not(reserves.archived))
    .orderBy(desc(reserves.isDefault), asc(reserves.name));
}

/** Holdings whose fund was never confirmed, and the funds to put them in (the default first). */
export async function listPendingHoldings(): Promise<{ holdings: PendingHolding[]; funds: FundOption[] }> {
  const [rows, funds] = await Promise.all([
    db
      .select({
        id: investments.id,
        name: investments.name,
        institution: investments.institution,
        balance: investments.balance,
        fundId: investments.fundId,
        fundConfirmedAt: investments.fundConfirmedAt,
        createdAt: investments.createdAt,
      })
      .from(investments)
      .orderBy(desc(investments.createdAt)),
    listFundOptions(),
  ]);
  const holdings = unconfirmedHoldings(rows).map(({ id, name, institution, balance, fundId, createdAt }) => ({
    id,
    name,
    institution,
    balance,
    fundId,
    firstSeen: todayInSaoPaulo(createdAt),
  }));
  return { holdings, funds: holdings.length > 0 ? funds : [] };
}
