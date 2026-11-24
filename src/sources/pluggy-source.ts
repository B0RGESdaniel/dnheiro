import type { SyncableSource } from "./types";

export class NotImplementedError extends Error {}

/**
 * Pluggy (Open Finance) — interface only for now.
 *
 * When implementing: authenticate with PLUGGY_CLIENT_ID / PLUGGY_CLIENT_SECRET, map
 * Pluggy accounts (type BANK → checking, CREDIT → credit) to ProviderAccount, and
 * transactions to RawTransaction using Pluggy's transaction id as externalId
 * (prefixed, e.g. "pluggy:<id>") and amounts converted to integer cents.
 */
export const pluggySource: SyncableSource = {
  name: "Pluggy",
  async listAccounts() {
    throw new NotImplementedError("Pluggy ainda não foi implementada");
  },
  async fetchTransactions() {
    throw new NotImplementedError("Pluggy ainda não foi implementada");
  },
};
