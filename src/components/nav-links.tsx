"use client";

import { ArrowLeftRight, ChartLine, Goal, House, Landmark, Lightbulb, RotateCwClock, Settings, Shapes, type LucideIcon } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";

export type NavItem = { href: string; label: string; icon: LucideIcon };

// The screens on top; Ajustes sits in the footer, beside Sincronizar.
const MENUS: Record<"main" | "footer", NavItem[]> = {
  main: [
    // The badge counts what waits in A revisar.
    { href: "/", label: "Início", icon: House },
    { href: "/insights", label: "Insights", icon: Lightbulb },
    { href: "/transactions", label: "Transações", icon: ArrowLeftRight },
    { href: "/categories", label: "Categorias", icon: Shapes },
    { href: "/recurring", label: "Recorrentes", icon: RotateCwClock },
    { href: "/goals", label: "Metas", icon: Goal },
    { href: "/accounts", label: "Contas", icon: Landmark },
    { href: "/investments", label: "Investimentos", icon: ChartLine },
  ],
  footer: [{ href: "/settings", label: "Ajustes", icon: Settings }],
};

export type NavMenu = keyof typeof MENUS;

const byHref = (href: string): NavItem => {
  const item = Object.values(MENUS)
    .flat()
    .find((i) => i.href === href);
  if (!item) throw new Error(`No menu item for ${href}`);
  return item;
};

/** On the phone: four screens in the tab bar; the rest, with Ajustes, in the Mais sheet. */
export const PHONE_TABS = ["/", "/transactions", "/categories", "/accounts"].map(byHref);
export const PHONE_MORE = ["/insights", "/recurring", "/goals", "/investments"].map(byHref);
export const SETTINGS_ITEM = byHref("/settings");

export function inArea(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Badges next to items, by href (e.g. the review count, streamed from the server). */
export type NavBadges = Partial<Record<string, ReactNode>>;

/** Without a pathname (the Suspense fallback while prerendering), nothing is highlighted. */
export function NavLinks({ menu, pathname, badges = {} }: { menu: NavMenu; pathname: string | null; badges?: NavBadges }) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    // While a click waits for its screen, the clicked item takes the highlight off the current one.
    <SidebarMenu className="group/nav">
      {MENUS[menu].map((item) => (
        <SidebarMenuItem key={item.href}>
          <SidebarMenuButton
            asChild
            isActive={inArea(pathname, item.href)}
            tooltip={item.label}
            className="has-data-pending:bg-brand-soft has-data-pending:text-primary data-[active=true]:bg-brand-soft data-[active=true]:text-primary group-has-data-pending/nav:data-[active=true]:not-has-data-pending:bg-transparent group-has-data-pending/nav:data-[active=true]:not-has-data-pending:text-sidebar-foreground"
          >
            <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)}>
              <item.icon />
              <NavLabel label={item.label} />
            </Link>
          </SidebarMenuButton>
          {badges[item.href] && (
            <SidebarMenuBadge className="peer-data-[active=true]/menu-button:text-primary">{badges[item.href]}</SidebarMenuBadge>
          )}
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

/** The item's label; pulses from the click until the screen arrives (useLinkStatus reads the enclosing Link). */
export function NavLabel({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return (
    <span data-pending={pending || undefined} className="data-pending:animate-pulse motion-reduce:animate-none">
      {label}
    </span>
  );
}

/** Reads the pathname, which suspends on routes with dynamic params (Cache Components). */
export function ActiveNavLinks({ menu, badges }: { menu: NavMenu; badges?: NavBadges }) {
  return <NavLinks menu={menu} pathname={usePathname()} badges={badges} />;
}

/** The current screen's name, from the menu; reads the pathname, so keep it inside Suspense. */
export function PageTitle() {
  const pathname = usePathname();
  const item = Object.values(MENUS)
    .flat()
    .find((i) => inArea(pathname, i.href));
  return item ? <h1 className="t-title">{item.label}</h1> : null;
}

export type MoneyLink = { href: string; name: string; color: string; sub?: string; amount: ReactNode; negative?: boolean };

/** An account or card under the menu, with its amount; opens its panel in Contas. */
export function MoneyLinks({ links }: { links: MoneyLink[] }) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <ul className="text-caption tabular-nums">
      {links.map((link) => (
        <li key={link.href}>
          <Link
            href={link.href}
            onClick={() => isMobile && setOpenMobile(false)}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sidebar-foreground hover:bg-sidebar-accent"
          >
            <ColorDot color={link.color} className="size-2" />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{link.name}</span>
              {link.sub && <span className={`block truncate text-xs ${link.negative ? "text-negative" : "text-muted-foreground"}`}>{link.sub}</span>}
            </span>
            <span className={link.negative ? "text-negative" : ""}>{link.amount}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
