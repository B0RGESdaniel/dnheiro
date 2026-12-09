"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { AccountType } from "../schema";
import { AccountDialog } from "./account-form";
import { Button } from "@/components/ui/button";

/** The top bar's "+": a new account or card. The dialogs live outside the menu, which unmounts on close. */
export function NewAccountMenu() {
  const [dialog, setDialog] = useState<AccountType | null>(null);
  const setOpen = (type: AccountType) => (open: boolean) => setDialog(open ? type : null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" aria-label="Criar">
            <Plus aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => setDialog("checking")}>Nova conta</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("credit")}>Novo cartão</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AccountDialog type="checking" open={dialog === "checking"} onOpenChange={setOpen("checking")} />
      <AccountDialog type="credit" open={dialog === "credit"} onOpenChange={setOpen("credit")} />
    </>
  );
}
