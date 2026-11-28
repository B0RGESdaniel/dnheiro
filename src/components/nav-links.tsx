"use client";

import { ArrowLeftRight, CalendarRange, House, Inbox, Landmark, Settings, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

type NavItem = { href: string; label: string; icon: LucideIcon };

// The four areas on top, Ajustes pinned to the bottom of the menu.
const GROUPS: { key: string; className?: string; items: NavItem[] }[] = [
  {
    key: "areas",
    items: [
      { href: "/", label: "Início", icon: House },
      { href: "/transactions", label: "Transações", icon: ArrowLeftRight },
      // Decisions the app could not take alone (recurring, transfers, tag and debt suggestions).
      { href: "/inbox", label: "Inbox", icon: Inbox },
      { href: "/planning", label: "Planejamento", icon: CalendarRange },
      { href: "/net-worth", label: "Patrimônio", icon: Landmark },
    ],
  },
  {
    key: "settings",
    className: "mt-auto",
    items: [{ href: "/settings", label: "Ajustes", icon: Settings }],
  },
];

function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Badges next to items, by href (e.g. the Inbox count, streamed from the server). */
export type NavBadges = Partial<Record<string, ReactNode>>;

/** Without a pathname (the Suspense fallback while prerendering), nothing is highlighted. */
export function NavLinks({ pathname, badges = {} }: { pathname: string | null; badges?: NavBadges }) {
  const { isMobile, setOpenMobile } = useSidebar();
  return GROUPS.map((group) => (
    <SidebarGroup key={group.key} className={group.className}>
      <SidebarGroupContent>
        <SidebarMenu>
          {group.items.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                asChild
                isActive={isActive(pathname, item.href)}
                tooltip={item.label}
                className="data-[active=true]:bg-brand-soft data-[active=true]:text-primary"
              >
                <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)}>
                  <item.icon />
                  <span>{item.label}</span>
                </Link>
              </SidebarMenuButton>
              {badges[item.href] && <SidebarMenuBadge>{badges[item.href]}</SidebarMenuBadge>}
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

/** Reads the pathname, which suspends on routes with dynamic params (Cache Components). */
export function ActiveNavLinks({ badges }: { badges?: NavBadges }) {
  return <NavLinks pathname={usePathname()} badges={badges} />;
}
