"use client";

import {
  ArrowLeftRight,
  CalendarDays,
  Landmark,
  Repeat,
  Tags,
  Upload,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

type NavItem = { href: string; label: string; icon: LucideIcon };

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Visão",
    items: [
      { href: "/", label: "Mês", icon: CalendarDays },
      { href: "/recurring", label: "Fixos", icon: Repeat },
      { href: "/net-worth", label: "Patrimônio", icon: Landmark },
    ],
  },
  {
    label: "Lançamentos",
    items: [
      { href: "/transactions", label: "Transações", icon: ArrowLeftRight },
      { href: "/import", label: "Importar", icon: Upload },
    ],
  },
  {
    label: "Ajustes",
    items: [
      { href: "/accounts", label: "Contas e cartões", icon: Wallet },
      { href: "/categories", label: "Categorias", icon: Tags },
    ],
  },
];

function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Without a pathname (the Suspense fallback while prerendering), nothing is highlighted. */
export function NavLinks({ pathname }: { pathname: string | null }) {
  const { isMobile, setOpenMobile } = useSidebar();
  return GROUPS.map((group) => (
    <SidebarGroup key={group.label}>
      <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {group.items.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton asChild isActive={isActive(pathname, item.href)} tooltip={item.label}>
                <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)}>
                  <item.icon />
                  <span>{item.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

/** Reads the pathname, which suspends on routes with dynamic params (Cache Components). */
export function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}
