"use client";

import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type ConfirmOptions = {
  /** The question, naming what is affected: `Excluir "Netflix"?` */
  title: string;
  /** What happens to everything else, when it isn't obvious from the title. */
  description?: ReactNode;
  /** The button's verb: "Excluir", "Desvincular". */
  action: string;
  /** Red button for what can't be taken back from the same place. */
  destructive?: boolean;
};

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/** One confirmation dialog for the whole app, opened with `useConfirm()`. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);

  const confirm = useCallback<Confirm>((next) => {
    resolver.current?.(false);
    setOptions(next);
    setOpen(true);
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function settle(confirmed: boolean) {
    resolver.current?.(confirmed);
    resolver.current = null;
    setOpen(false);
  }

  return (
    <ConfirmContext value={confirm}>
      {children}
      <Dialog open={open} onOpenChange={(next) => !next && settle(false)}>
        {options && (
          <DialogContent showCloseButton={false} className="gap-5 sm:max-w-md">
            <DialogHeader className="text-left">
              <DialogTitle className="text-base leading-snug text-balance">{options.title}</DialogTitle>
              {/* Radix wants a description or an explicit opt-out. */}
              <DialogDescription className={options.description ? "text-pretty" : "sr-only"}>
                {options.description ?? options.title}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancelar</Button>
              </DialogClose>
              <Button variant={options.destructive ? "destructive" : "default"} onClick={() => settle(true)}>
                {options.action}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </ConfirmContext>
  );
}

/** Asks before an action; resolves `true` only when the action button was pressed. */
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm needs a ConfirmProvider above it");
  return confirm;
}
