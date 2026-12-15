"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";
import { MORE_ROW, MORE_ROW_ACTIVE } from "@/components/more-row";
import { NavLabel, PHONE_MORE, PHONE_TABS, SETTINGS_ITEM, inArea, type NavItem } from "@/components/nav-links";
import { BottomSheet } from "@/components/bottom-sheet";
import { SheetTrigger } from "@/components/ui/sheet";
import { Ellipsis } from "lucide-react";

const tabClass = (active: boolean) =>
  `relative flex min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] font-medium outline-none focus-visible:bg-muted [&_svg]:size-5.5 ${active ? "text-primary" : "text-muted-foreground"}`;

type TabBarProps = {
  /** The review count, streamed from the server; drawn on Início's tab. */
  badge?: ReactNode;
  /** The rows between the screens and Ajustes in Mais (Esconder valores, Sincronizar). */
  extras: ReactNode;
};

/**
 * The phone's navigation (below md, where the sidebar would be a drawer): four screens and Mais, which opens a
 * sheet with the other screens, the privacy toggle, sync and Ajustes. Without a pathname (the Suspense fallback
 * while prerendering), nothing is highlighted.
 */
export function TabBar({ pathname, badge, extras }: TabBarProps & { pathname: string | null }) {
  const [open, setOpen] = useState(false);
  const moreActive = [...PHONE_MORE, SETTINGS_ITEM].some((i) => inArea(pathname, i.href));

  // Picking a screen in the sheet closes it; the toggles keep it open.
  function closeOnLink(event: MouseEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
  }

  // transform-gpu: its own compositing layer. Without it iOS (the PWA) redraws the fixed bar with the page when a
  // navigation changes the page's height a lot, and the bar slides away and back.
  return (
    <nav
      aria-label="Telas"
      className="fixed inset-x-0 transform-gpu bottom-0 z-20 grid h-(--bottom-chrome) grid-cols-5 border-t border-border bg-background pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden"
    >
      {PHONE_TABS.map((item) => (
        <Link key={item.href} href={item.href} aria-current={inArea(pathname, item.href) ? "page" : undefined} className={tabClass(inArea(pathname, item.href))}>
          <item.icon aria-hidden />
          <NavLabel label={item.label} />
          {item.href === "/" && badge}
        </Link>
      ))}
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title="Mais"
        onClick={closeOnLink}
        trigger={
          <SheetTrigger className={tabClass(moreActive)}>
            <Ellipsis aria-hidden />
            Mais
          </SheetTrigger>
        }
      >
        {PHONE_MORE.map((item) => (
          <MoreLink key={item.href} item={item} active={inArea(pathname, item.href)} />
        ))}
        <div className="h-3" />
        {extras}
        <MoreLink item={SETTINGS_ITEM} active={inArea(pathname, SETTINGS_ITEM.href)} />
      </BottomSheet>
    </nav>
  );
}

function MoreLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} className={`${MORE_ROW} ${active ? MORE_ROW_ACTIVE : ""}`}>
      <item.icon aria-hidden />
      <NavLabel label={item.label} />
    </Link>
  );
}

/** Reads the pathname, which suspends on routes with dynamic params (Cache Components). */
export function ActiveTabBar(props: TabBarProps) {
  return <TabBar pathname={usePathname()} {...props} />;
}
