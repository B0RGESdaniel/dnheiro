"use client";

import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The "⋯" that opens an item's actions (DESIGN.md, Menus): one size and one glyph everywhere. */
export function MoreButton({ disabled, label = "Mais ações" }: { disabled?: boolean; label?: string }) {
  return (
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon-sm" aria-label={label} className="text-muted-foreground" disabled={disabled}>
        <Ellipsis aria-hidden />
      </Button>
    </DropdownMenuTrigger>
  );
}
