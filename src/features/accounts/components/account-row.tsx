"use client";

import Link from "next/link";
import { useActionState, useCallback, useState } from "react";
import { deleteAccount } from "../actions";
import type { AccountListItem } from "../queries";
import type { AccountFormState } from "../schema";
import { ConnectAccount } from "@/features/sync/components/connect-account";
import { formatDateTime } from "@/lib/dates";
import { AccountForm } from "./account-form";
import { AccountName } from "./account-name";

const initialState: AccountFormState = { ok: false };

export function AccountRow({ account }: { account: AccountListItem }) {
  const [editing, setEditing] = useState(false);
  const [deleteState, deleteAction, deleting] = useActionState(deleteAccount, initialState);
  const stopEditing = useCallback(() => setEditing(false), []);
  const hasTransactions = account.transactionCount > 0;

  if (editing) {
    return (
      <li className="py-3">
        <AccountForm type={account.type} account={account} onDone={stopEditing} />
      </li>
    );
  }

  const details = [
    account.institution,
    account.type === "credit" ? `fecha dia ${account.closingDay}, vence dia ${account.dueDay}` : null,
    `${account.transactionCount} transações`,
    account.source === "pluggy" && account.providerUpdatedAt
      ? `banco lido pelo Meu Pluggy em ${formatDateTime(account.providerUpdatedAt)}`
      : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-medium">
          <AccountName name={account.name} color={account.color} />
          <span
            className={`rounded px-1.5 py-0.5 text-xs font-normal ${
              account.source === "pluggy" ? "bg-sky-50 text-sky-800" : "bg-zinc-100 text-zinc-600"
            }`}
          >
            {account.source === "pluggy" ? "Open Finance" : "Manual"}
          </span>
        </p>
        <p className="pl-4 text-zinc-500">{details.join(" · ")}</p>
      </div>
      <ConnectAccount accountId={account.id} accountType={account.type} connected={account.source === "pluggy"} />
      {account.type === "credit" && (
        <Link href={`/cards?card=${account.id}`} className="btn-secondary">
          Faturas
        </Link>
      )}
      <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
        Editar
      </button>
      <form
        action={deleteAction}
        onSubmit={(e) => {
          if (!confirm(`Excluir "${account.name}"?`)) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={account.id} />
        <button
          type="submit"
          disabled={deleting || hasTransactions}
          title={hasTransactions ? "Não é possível excluir porque há transações" : undefined}
          className="btn-secondary text-red-600 disabled:text-zinc-400"
        >
          Excluir
        </button>
      </form>
      {deleteState.message && !deleteState.ok && <p className="w-full text-red-600">{deleteState.message}</p>}
    </li>
  );
}
