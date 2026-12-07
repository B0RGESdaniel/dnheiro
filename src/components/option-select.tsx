"use client";

import type { ComponentProps, ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";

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
  name?: string;
  required?: boolean;
};

/** A shadcn Select over plain options, with null for "none" and color dots. */
export function OptionSelect({ value, onValueChange, options = [], groups = [], noneLabel, placeholder, colored, name, required, disabled, ...triggerProps }: Props) {
  const item = (o: SelectOption) => (
    <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
      {o.color !== undefined && <ColorDot color={o.color} />}
      <span className="truncate">{o.label}</span>
    </SelectItem>
  );
  return (
    <Select
      value={value ?? (noneLabel ? NONE : "")}
      onValueChange={(v) => onValueChange(v === NONE ? null : v)}
      name={name}
      required={required}
      disabled={disabled}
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
