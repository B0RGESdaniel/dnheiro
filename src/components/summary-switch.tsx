"use client";

import { ArrowLeftRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Option = { value: string; label: string; href?: string };

/**
 * The icon in a summary card's top right corner that picks what the card shows. Options with
 * an `href` navigate (the view lives in the URL); the others call `onChange`.
 */
export function SummaryViewMenu({ value, options, onChange }: { value: string; options: Option[]; onChange?: (value: string) => void }) {
  const router = useRouter();
  const current = options.find((o) => o.value === value);
  const select = (next: string) => {
    const option = options.find((o) => o.value === next);
    if (option?.href) router.push(option.href, { scroll: false });
    else onChange?.(next);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Ver: ${current?.label ?? ""}`} className="absolute top-3 right-3 text-muted-foreground">
          <ArrowLeftRight aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={value} onValueChange={select}>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A summary card whose body switches between views kept on the client (Recorrentes / Parcelas). */
export function SummarySwitch({ label, views }: { label: string; views: { label: string; content: ReactNode }[] }) {
  const [current, setCurrent] = useState(0);
  return (
    <section aria-label={label} className="card relative">
      <SummaryViewMenu value={String(current)} options={views.map((v, i) => ({ value: String(i), label: v.label }))} onChange={(v) => setCurrent(Number(v))} />
      {views[current]?.content}
    </section>
  );
}
