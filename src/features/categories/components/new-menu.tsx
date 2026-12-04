"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CategoryDialog } from "./category-form";
import { GroupDialog } from "./group-form";

type Option = { id: string; name: string };

/** The top bar's "+": a new category or group. The dialogs live outside the menu, which unmounts on close. */
export function NewMenu({ groups }: { groups: Option[] }) {
  const [dialog, setDialog] = useState<"category" | "group" | null>(null);
  const setOpen = (kind: "category" | "group") => (open: boolean) => setDialog(open ? kind : null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Criar" className="btn-secondary flex shrink-0 items-center py-1.5">
          <Plus className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={() => setDialog("category")}>Nova categoria</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("group")}>Novo grupo</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CategoryDialog groups={groups} open={dialog === "category"} onOpenChange={setOpen("category")} />
      <GroupDialog open={dialog === "group"} onOpenChange={setOpen("group")} />
    </>
  );
}
