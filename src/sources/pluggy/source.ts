import "server-only";
import { PluggyClient } from "pluggy-sdk";
import { env } from "@/lib/env";
import type { ProviderAccount, SourceResult, SyncableSource } from "../types";
import {
  mapBill,
  mapInvestment,
  mapInvestmentMovement,
  mapTransaction,
  PLUGGY_ID_PREFIX,
  toCents,
  type MappedInvestmentMovement,
  type PluggyAccountKind,
} from "./map";

export class PluggyNotConfiguredError extends Error {
  constructor() {
    super("Pluggy não configurada (PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_ITEM_IDS)");
  }
}

/** Pluggy's maximum page size. */
const INVESTMENTS_PAGE_SIZE = 500;
/** Holdings whose movements are fetched at the same time. */
const MOVEMENT_CONCURRENCY = 5;

let client: PluggyClient | null = null;

function getClient(): PluggyClient {
  if (!pluggySource.isConfigured()) throw new PluggyNotConfiguredError();
  client ??= new PluggyClient({ clientId: env.PLUGGY_CLIENT_ID!, clientSecret: env.PLUGGY_CLIENT_SECRET! });
  return client;
}

function kindOf(type: "BANK" | "CREDIT"): PluggyAccountKind {
  return type === "CREDIT" ? "credit" : "checking";
}

/**
 * Pluggy through Meu Pluggy (personal use). Item ids come from PLUGGY_ITEM_IDS because
 * listing items is not available for Meu Pluggy; Meu Pluggy refreshes them every 24h.
 */
export const pluggySource: SyncableSource = {
  name: "Open Finance (Pluggy)",

  isConfigured() {
    return !!env.PLUGGY_CLIENT_ID && !!env.PLUGGY_CLIENT_SECRET && env.PLUGGY_ITEM_IDS.length > 0;
  },

  async listAccounts(): Promise<ProviderAccount[]> {
    const pluggy = getClient();
    const perItem = await Promise.all(env.PLUGGY_ITEM_IDS.map((itemId) => pluggy.fetchAccounts(itemId)));
    return perItem
      .flatMap((page) => page.results)
      .map((a) => ({
        externalId: a.id,
        name: (a.marketingName ?? a.name).trim(),
        type: kindOf(a.type),
        institution: a.name.trim(),
      }));
  },

  async fetchTransactions({ externalAccountId, from, to }): Promise<SourceResult> {
    const pluggy = getClient();
    const account = await pluggy.fetchAccount(externalAccountId);
    const kind = kindOf(account.type);
    const [transactions, item] = await Promise.all([
      pluggy.fetchAllTransactions(externalAccountId, { dateFrom: from, dateTo: to }),
      pluggy.fetchItem(account.itemId),
    ]);
    return {
      origin: "pluggy",
      kind: kind === "credit" ? "bill" : "statement",
      bank: "generic",
      transactions: transactions.map((t) => mapTransaction(t, kind)),
      // A card's balance is its used limit, future installments included.
      balance: kind === "checking" ? toCents(account.balance) : -toCents(account.balance),
      providerUpdatedAt: item.lastUpdatedAt ? new Date(item.lastUpdatedAt) : null,
    };
  },

  async fetchBills(externalAccountId) {
    const { results } = await getClient().fetchCreditCardBills(externalAccountId);
    return results.map(mapBill);
  },

  async fetchInvestments() {
    const pluggy = getClient();
    const perItem = await Promise.all(
      env.PLUGGY_ITEM_IDS.map((itemId) => pluggy.fetchInvestments(itemId, undefined, { pageSize: INVESTMENTS_PAGE_SIZE })),
    );
    return perItem.flatMap((page) => {
      if (page.totalPages > 1) throw new Error(`Mais de ${INVESTMENTS_PAGE_SIZE} investimentos num item: paginação não suportada`);
      return page.results.map(mapInvestment);
    });
  },

  /** Every movement of each holding (by our external id), all pages. */
  async fetchInvestmentMovements(investmentExternalIds: string[]): Promise<MappedInvestmentMovement[]> {
    const pluggy = getClient();
    const movements: MappedInvestmentMovement[] = [];
    // A few at a time: one request per holding.
    for (let i = 0; i < investmentExternalIds.length; i += MOVEMENT_CONCURRENCY) {
      const batch = investmentExternalIds.slice(i, i + MOVEMENT_CONCURRENCY);
      const pages = await Promise.all(
        batch.map(async (externalId) => {
          const id = externalId.slice(PLUGGY_ID_PREFIX.length);
          const results = [];
          for (let page = 1; ; page++) {
            const response = await pluggy.fetchInvestmentTransactions(id, { pageSize: INVESTMENTS_PAGE_SIZE, page });
            results.push(...response.results);
            if (page >= response.totalPages) break;
          }
          return results.flatMap((tx) => mapInvestmentMovement(tx, externalId) ?? []);
        }),
      );
      movements.push(...pages.flat());
    }
    return movements;
  },
};
