"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { cn } from "cn";
import { ColorDot } from "@/components/color-dot";
import { ColorPill } from "@/components/color-pill";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  selectTriggerClassName,
} from "@/components/ui/select";

/** An option with a `color` key (even null) gets a ColorDot beside the label. */
export type SelectOption = { value: string; label: ReactNode; color?: string | null; disabled?: boolean };
export type SelectOptionGroup = { label: string; options: SelectOption[] };

/** Radix reserves "" for "no value", so the "none" option (null outside) gets its own value inside. */
const NONE = "__none__";

type Props = Omit<ComponentProps<typeof SelectTrigger>, "children" | "defaultValue" | "value" | "dir"> & {
  value: string | null;
  onValueChange: (value: string | null) => void;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  /** A real option meaning null ("Sem categoria", "Nenhuma"); without it, null shows the placeholder. */
  noneLabel?: string;
  placeholder?: string;
  /** A hollow ColorDot on the none option, lined up with the options' dots. */
  colored?: boolean;
  /** Colored options as a ColorPill instead of a dot (categories). */
  pill?: boolean;
  /** A search box over the options (long lists, like categories); string labels are what it matches. */
  searchable?: boolean;
  name?: string;
  required?: boolean;
  /** Controlled open state, for a bar where only one menu may be open at a time. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** A shadcn Select over plain options, with null for "none" and color dots; a Combobox when `searchable`. */
export function OptionSelect({ searchable, ...props }: Props) {
  return searchable ? <SearchSelect {...props} /> : <PlainSelect {...props} />;
}

function OptionLabel({ option, pill }: { option: SelectOption; pill?: boolean }) {
  if (pill && option.color !== undefined) return <ColorPill color={option.color}>{option.label}</ColorPill>;
  return (
    <>
      {option.color !== undefined && <ColorDot color={option.color} />}
      <span className="truncate">{option.label}</span>
    </>
  );
}

function PlainSelect({ value, onValueChange, options = [], groups = [], noneLabel, placeholder, colored, pill, name, required, disabled, open, onOpenChange, ...triggerProps }: Props) {
  const item = (o: SelectOption) => (
    <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
      <OptionLabel option={o} pill={pill} />
    </SelectItem>
  );
  return (
    <Select
      value={value ?? (noneLabel ? NONE : "")}
      onValueChange={(v) => onValueChange(v === NONE ? null : v)}
      name={name}
      required={required}
      disabled={disabled}
      open={open}
      onOpenChange={onOpenChange}
    >
      <SelectTrigger {...triggerProps}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel && item({ value: NONE, label: noneLabel, color: colored ? null : undefined })}
        {options.map(item)}
        {groups.map(
          (g) =>
            g.options.length > 0 && (
              <SelectGroup key={g.label}>
                <SelectLabel>{g.label}</SelectLabel>
                {g.options.map(item)}
              </SelectGroup>
            ),
        )}
      </SelectContent>
    </Select>
  );
}

/** Lowercase without accents, so "saude" finds "Saúde". */
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Items are keyed by value (ids); the label travels in `keywords`. */
const matchLabel = (_value: string, search: string, keywords?: string[]) => (keywords?.some((k) => fold(k).includes(fold(search))) ? 1 : 0);

function SearchSelect({
  value,
  onValueChange,
  options = [],
  groups = [],
  noneLabel,
  placeholder,
  colored,
  pill,
  name,
  disabled,
  size = "default",
  className,
  open: openProp,
  onOpenChange,
  ...triggerProps
}: Omit<Props, "searchable">) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const contentId = useId();
  const none: SelectOption | null = noneLabel ? { value: NONE, label: noneLabel, color: colored ? null : undefined } : null;
  const all = [...(none ? [none] : []), ...options, ...groups.flatMap((g) => g.options)];
  const selected = all.find((o) => o.value === (value ?? NONE));

  const item = (o: SelectOption, forceMount = false) => (
    <CommandItem
      key={o.value}
      forceMount={forceMount}
      value={o.value}
      keywords={[typeof o.label === "string" ? o.label : o.value]}
      disabled={o.disabled}
      onSelect={() => {
        onValueChange(o.value === NONE ? null : o.value);
        setOpen(false);
      }}
    >
      <OptionLabel option={o} pill={pill} />
      <CheckIcon className={cn("ml-auto size-4", o === selected ? "opacity-100" : "opacity-0")} />
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={contentId}
          disabled={disabled}
          data-size={size}
          data-placeholder={selected ? undefined : ""}
          className={cn(selectTriggerClassName, className)}
          {...triggerProps}
        >
          <span data-slot="select-value">{selected ? <OptionLabel option={selected} pill={pill} /> : placeholder}</span>
          <ChevronDownIcon className="size-4 opacity-50" />
        </button>
      </PopoverTrigger>
      {name && <input type="hidden" name={name} value={value ?? ""} />}
      <PopoverContent id={contentId} align="start" className="w-(--radix-popover-trigger-width) min-w-56 p-0">
        <Command filter={matchLabel}>
          <CommandInput placeholder="Buscar…" />
          <CommandList>
            <CommandEmpty>Nada encontrado</CommandEmpty>
            {/* "None" stays visible whatever the search. */}
            {none && <CommandGroup forceMount>{item(none, true)}</CommandGroup>}
            {options.length > 0 && <CommandGroup>{options.map((o) => item(o))}</CommandGroup>}
            {groups.map(
              (g) =>
                g.options.length > 0 && (
                  <CommandGroup key={g.label} heading={g.label}>
                    {g.options.map((o) => item(o))}
                  </CommandGroup>
                ),
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
