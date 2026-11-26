"use client";

import {
  ArrowLeftRight,
  CalendarClock,
  CalendarDays,
  CreditCard,
  FolderKanban,
  Goal,
  HandCoins,
  Inbox,
  Landmark,
  PiggyBank,
  RefreshCw,
  Repeat,
  Tags,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

type NavItem = { href: string; label: string; icon: LucideIcon };

const GROUPS: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { href: "/inbox", label: "Inbox", icon: Inbox },
      { href: "/", label: "Agora", icon: CalendarClock },
      { href: "/month", label: "Mês", icon: CalendarDays },
      { href: "/cards", label: "Cartões", icon: CreditCard },
      { href: "/transactions", label: "Transações", icon: ArrowLeftRight },
    ],
  },
  {
    label: "Planejamento",
    items: [
      { href: "/budget", label: "Orçamento", icon: PiggyBank },
      { href: "/recurring", label: "Fixos", icon: Repeat },
      { href: "/goals", label: "Objetivos", icon: Goal },
      { href: "/projects", label: "Projetos", icon: FolderKanban },
      { href: "/debts", label: "A receber e a pagar", icon: HandCoins },
      { href: "/net-worth", label: "Patrimônio", icon: Landmark },
    ],
  },
  {
    label: "Gerenciar",
    items: [
      { href: "/accounts", label: "Contas e cartões", icon: Wallet },
      { href: "/categories", label: "Categorias e regras", icon: Tags },
    ],
  },
  {
    label: "Dados",
    items: [{ href: "/data", label: "Sincronizar e importar", icon: RefreshCw }],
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
    <SidebarGroup key={group.label ?? "top"}>
      {group.label && <SidebarGroupLabel>{group.label}</SidebarGroupLabel>}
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
