"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { AccountType } from "../schema";
import { AccountDialog } from "./account-form";

/** The top bar's "+": a new account or card. The dialogs live outside the menu, which unmounts on close. */
export function NewAccountMenu() {
  const [dialog, setDialog] = useState<AccountType | null>(null);
  const setOpen = (type: AccountType) => (open: boolean) => setDialog(open ? type : null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Criar" className="btn-secondary flex shrink-0 items-center py-1.5">
          <Plus className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={() => setDialog("checking")}>Nova conta</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("credit")}>Novo cartão</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AccountDialog type="checking" open={dialog === "checking"} onOpenChange={setOpen("checking")} />
      <AccountDialog type="credit" open={dialog === "credit"} onOpenChange={setOpen("credit")} />
    </>
  );
}
