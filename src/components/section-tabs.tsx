"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type SectionTab = { href: string; label: string };

/** Tabs between the pages of an area. Without a pathname (Suspense fallback) none is highlighted. */
export function SectionTabs({ tabs, pathname }: { tabs: SectionTab[]; pathname: string | null }) {
  return (
    <nav aria-label="Seções" className="-mx-1 flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors ${
              active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ActiveSectionTabs({ tabs }: { tabs: SectionTab[] }) {
  return <SectionTabs tabs={tabs} pathname={usePathname()} />;
}
