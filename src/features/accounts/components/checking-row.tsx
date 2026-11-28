import { formatDateTime } from "@/lib/dates";
import type { AccountListItem } from "../queries";
import { AccountDialog } from "./account-form";

/** A checking account: bank badge, source and what it holds; Editar opens the rest. */
export function CheckingRow({ account }: { account: AccountListItem }) {
  const connected = account.source === "pluggy";
  const details = [
    account.institution,
    `${account.transactionCount} transações`,
    connected && account.providerUpdatedAt ? `lida ${formatDateTime(account.providerUpdatedAt)}` : null,
  ].filter(Boolean);

  return (
    <li className="flex items-center gap-3 py-2.5">
      <InstitutionBadge institution={account.institution} color={account.color} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 font-medium">
          {account.name}
          <SourceChip connected={connected} />
        </p>
        <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>
      </div>
      <AccountDialog
        type="checking"
        account={account}
        trigger={
          <button type="button" className="btn-secondary px-2.5 py-1 text-xs">
            Editar
          </button>
        }
      />
    </li>
  );
}

/** The bank's first two letters on its color. */
export function InstitutionBadge({ institution, color }: { institution: string; color: string }) {
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-[9px] text-xs font-semibold text-white"
      style={{ backgroundColor: color }}
    >
      {institution.slice(0, 2)}
    </span>
  );
}

export function SourceChip({ connected }: { connected: boolean }) {
  return connected ? (
    <span className="rounded-full bg-brand-soft px-1.5 text-[11px] font-normal text-primary">Open Finance</span>
  ) : (
    <span className="rounded-full bg-muted px-1.5 text-[11px] font-normal text-muted-foreground">Manual</span>
  );
}
