"use client";

import { useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type CardTab = { value: string; label: ReactNode; actions?: ReactNode; content: ReactNode };

/** A card whose body switches between tabs; the selected tab's actions sit on the right of the tab list. */
export function CardTabs({ label, tabs }: { label: string; tabs: CardTab[] }) {
  const [value, setValue] = useState(tabs[0]?.value ?? "");
  const actions = tabs.find((t) => t.value === value)?.actions;
  return (
    <Tabs value={value} onValueChange={setValue} className="card gap-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList aria-label={label}>
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* On the phone the actions take their own line, under the tabs. */}
        {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-end">{actions}</div>}
      </div>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value}>
          {t.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
