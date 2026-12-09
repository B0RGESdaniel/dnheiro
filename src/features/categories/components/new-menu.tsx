"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CategoryDialog } from "./category-form";
import { GroupDialog } from "./group-form";
import { Button } from "@/components/ui/button";

type Option = { id: string; name: string };

/** The top bar's "+": a new category or group. The dialogs live outside the menu, which unmounts on close. */
export function NewMenu({ groups }: { groups: Option[] }) {
  const [dialog, setDialog] = useState<"category" | "group" | null>(null);
  const setOpen = (kind: "category" | "group") => (open: boolean) => setDialog(open ? kind : null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" aria-label="Criar">
            <Plus aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => setDialog("category")}>Nova categoria</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("group")}>Novo grupo</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CategoryDialog groups={groups} open={dialog === "category"} onOpenChange={setOpen("category")} />
      <GroupDialog open={dialog === "group"} onOpenChange={setOpen("group")} />
    </>
  );
}
