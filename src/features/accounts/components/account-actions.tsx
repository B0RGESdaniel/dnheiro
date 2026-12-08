"use client";

import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useRun } from "@/lib/use-run";
import { deleteAccount } from "../actions";
import { AccountDialog } from "./account-form";

type Props = Parameters<typeof AccountDialog>[0];

/** The account or card panel's "⋯": editing (name, color, a card's closing and due days) and deleting. */
export function AccountActions({ type, account }: { type: Props["type"]; account: NonNullable<Props["account"]> }) {
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useRun();
  const confirm = useConfirm();
  const isCard = type === "credit";
  return (
    <>
      {error && <span className="truncate text-xs text-destructive">{error}</span>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-xs" aria-label="Mais ações" className="text-muted-foreground" disabled={pending}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={() => setEditing(true)}>{isCard ? "Renomear, cor e dias da fatura" : "Renomear e cor"}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={async () => {
              if (await confirm({ title: `Excluir "${account.name}"?`, action: "Excluir", destructive: true })) run(() => deleteAccount(account.id));
            }}
          >
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AccountDialog type={type} account={account} open={editing} onOpenChange={setEditing} />
    </>
  );
}
