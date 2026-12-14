"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { CheckIcon, ChevronLeft, Search } from "lucide-react";
import { cn } from "cn";
import { ColorDot } from "@/components/color-dot";
import { ColorPill } from "@/components/color-pill";
import { MORE_ROW } from "@/components/more-row";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

type Props = Pick<ComponentProps<typeof Sheet>, "open" | "onOpenChange"> & {
  /** Read by screen readers; the sheet draws its own heading when it needs one (SheetBar). */
  title: string;
  /** The trigger, as a SheetTrigger, when the sheet isn't opened from state. */
  trigger?: ReactNode;
  className?: string;
  children: ReactNode;
} & Pick<ComponentProps<typeof SheetContent>, "onClick">;

/**
 * The phone's sheet from the bottom (Mais, the filters, the bulk pickers): grabber, rounded top, popover color,
 * the home indicator's safe area under it. Taller content scrolls inside (SheetScroll), up to 85% of the screen.
 */
export function BottomSheet({ open, onOpenChange, title, trigger, className, onClick, children }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger}
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        onClick={onClick}
        className={cn("max-h-[85dvh] gap-0 rounded-t-2xl border-input bg-popover pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]", className)}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <div aria-hidden className="mx-auto mb-2 h-1.25 w-9 shrink-0 rounded-full bg-input" />
        {children}
      </SheetContent>
    </Sheet>
  );
}

/** The part of a sheet that scrolls when it doesn't fit. */
export function SheetScroll({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>;
}

/** A sheet's heading line: an optional back arrow, the title and an action on the right ("Limpar"). */
export function SheetBar({ title, onBack, action }: { title: string; onBack?: () => void; action?: ReactNode }) {
  return (
    <div className={`flex h-12 shrink-0 items-center gap-1 pr-3 ${onBack ? "pl-2" : "pl-5"}`}>
      {onBack && (
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Voltar">
          <ChevronLeft className="size-5" aria-hidden />
        </Button>
      )}
      <h2 className="mr-auto text-base font-semibold">{title}</h2>
      {action}
    </div>
  );
}

export type SheetOption = { id: string; name: string; color?: string | null };

type ListProps = {
  label: string;
  options: SheetOption[];
  /** After a divider: "Sem categoria", "Qualquer recorrente". */
  extra?: SheetOption[];
  /** Colored options as a ColorPill instead of a dot (categories). */
  pill?: boolean;
  /** Checked ids. With `multiple`, each row has a box; without, the picked one gets a check. */
  selected: string[];
  multiple?: boolean;
  onPick: (id: string) => void;
};

/** The options of a sheet, with a search over long lists. */
export function SheetOptionList({ label, options, extra = [], pill, selected, multiple, onPick }: ListProps) {
  const [query, setQuery] = useState("");
  const matches = (o: SheetOption) => o.name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"));
  const shownOptions = options.filter(matches);
  const shownExtra = extra.filter(matches);
  const row = (o: SheetOption) => {
    const on = selected.includes(o.id);
    return (
      <button key={o.id} type="button" role={multiple ? "checkbox" : "radio"} aria-checked={on} onClick={() => onPick(o.id)} className={MORE_ROW}>
        {multiple && (
          <span
            aria-hidden
            className={`grid size-5 shrink-0 place-items-center rounded-md border-[1.5px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-faint"}`}
          >
            {on && <CheckIcon className="size-3.5! text-current!" strokeWidth={3} />}
          </span>
        )}
        {pill && o.color !== undefined ? (
          <ColorPill color={o.color}>{o.name}</ColorPill>
        ) : (
          <>
            {o.color !== undefined && <ColorDot color={o.color} />}
            <span className="truncate">{o.name}</span>
          </>
        )}
        {!multiple && on && <CheckIcon className="ml-auto text-primary!" aria-hidden />}
      </button>
    );
  };

  return (
    <>
      {options.length + extra.length > 6 && (
        <label className="mx-4 mb-2 flex shrink-0 items-center gap-2 rounded-lg border border-input bg-background px-3">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            aria-label={`Buscar ${label.toLowerCase()}`}
            className="h-11 w-full bg-transparent text-base outline-none placeholder:text-faint"
          />
        </label>
      )}
      <SheetScroll>
        <div role={multiple ? "group" : "radiogroup"} aria-label={label}>
          {shownOptions.map(row)}
          {shownExtra.length > 0 && shownOptions.length > 0 && <div className="mx-5 my-1.5 h-px bg-input" />}
          {shownExtra.map(row)}
          {shownOptions.length + shownExtra.length === 0 && <p className="px-5 py-3 text-sm text-muted-foreground">Nada encontrado.</p>}
        </div>
      </SheetScroll>
    </>
  );
}
