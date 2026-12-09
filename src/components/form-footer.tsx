"use client";

import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";

/**
 * A dialog's footer (DESIGN.md, Components > Menus and dialogs): "Cancelar" (outline) then the main action, both default
 * size, on the right; a destructive action, only where the item has no "⋯", on the left. Pass `onCancel` when
 * the form is not inside a Dialog (DialogClose needs one).
 */
export function FormFooter({ children, danger, onCancel }: { children: ReactNode; danger?: ReactNode; onCancel?: () => void }) {
  const cancel = (
    <Button type="button" variant="outline" onClick={onCancel}>
      Cancelar
    </Button>
  );
  return (
    <DialogFooter className={danger ? "sm:justify-between" : undefined}>
      {danger}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        {onCancel ? cancel : <DialogClose asChild>{cancel}</DialogClose>}
        {children}
      </div>
    </DialogFooter>
  );
}

/** The destructive action on a footer's left: ghost, in red. */
export function DangerButton({ children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="ghost" className="text-negative hover:text-negative" {...props}>
      {children}
    </Button>
  );
}
