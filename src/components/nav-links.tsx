"use client";

import { ArrowLeftRight, CalendarRange, ChevronRight, House, Inbox, Landmark, Settings, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";

type NavPage = { href: string; label: string };
/** An area: with `pages`, the area opens and closes their list in the menu; without, it is a link. */
type NavArea = { href: string; label: string; icon: LucideIcon; pages?: NavPage[] };

// The areas on top, Ajustes pinned to the bottom of the menu.
const GROUPS: { key: string; className?: string; areas: NavArea[] }[] = [
  {
    key: "areas",
    areas: [
      { href: "/", label: "Início", icon: House },
      {
        href: "/transactions",
        label: "Transações",
        icon: ArrowLeftRight,
        pages: [
          { href: "/transactions", label: "Lista" },
          { href: "/transactions/bills", label: "Faturas" },
          { href: "/transactions/tags", label: "Tags" },
        ],
      },
      // Decisions the app could not take alone (recurring, transfers, tag and debt suggestions).
      { href: "/inbox", label: "Inbox", icon: Inbox },
      {
        href: "/planning",
        label: "Planejamento",
        icon: CalendarRange,
        pages: [
          { href: "/planning", label: "Orçamento" },
          { href: "/planning/upcoming", label: "Próximos meses" },
          { href: "/planning/commitments", label: "Compromissos" },
        ],
      },
      { href: "/net-worth", label: "Patrimônio", icon: Landmark },
    ],
  },
  {
    key: "settings",
    className: "mt-auto",
    areas: [
      {
        href: "/settings",
        label: "Ajustes",
        icon: Settings,
        pages: [
          { href: "/settings", label: "Contas e cartões" },
          { href: "/settings/categories", label: "Categorias" },
          { href: "/settings/rules", label: "Regras" },
          { href: "/settings/salary", label: "Salário e férias" },
          { href: "/settings/data", label: "Sincronizar e importar" },
        ],
      },
    ],
  },
];

// Used often: listed open until closed. Ajustes starts open only while one of its pages is on screen.
const OPEN_BY_DEFAULT = ["/transactions", "/planning"];

function inArea(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Badges next to items, by href (e.g. the Inbox count, streamed from the server). */
export type NavBadges = Partial<Record<string, ReactNode>>;

/** The page the pathname is in: the longest href it starts with (a tag's page lights Tags, not Lista). */
function currentPage(pathname: string | null, pages: { href: string }[]): string | undefined {
  return pages
    .filter((page) => inArea(pathname, page.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/** Without a pathname (the Suspense fallback while prerendering), nothing is highlighted. */
export function NavLinks({ pathname, badges = {} }: { pathname: string | null; badges?: NavBadges }) {
  const { isMobile, setOpenMobile, state, setOpen: setSidebarOpen } = useSidebar();
  // What the user opened or closed by hand; the rest follows OPEN_BY_DEFAULT and the area on screen.
  const [chosen, setChosen] = useState<Partial<Record<string, boolean>>>({});
  const close = () => isMobile && setOpenMobile(false);

  return GROUPS.map((group) => (
    <SidebarGroup key={group.key} className={group.className}>
      <SidebarGroupContent>
        <SidebarMenu>
          {group.areas.map((area) => {
            const current = inArea(pathname, area.href);
            if (!area.pages) {
              return (
                <SidebarMenuItem key={area.href}>
                  <SidebarMenuButton
                    asChild
                    isActive={current}
                    tooltip={area.label}
                    className="data-[active=true]:bg-brand-soft data-[active=true]:text-primary"
                  >
                    <Link href={area.href} onClick={close}>
                      <area.icon />
                      <span>{area.label}</span>
                    </Link>
                  </SidebarMenuButton>
                  {badges[area.href] && <SidebarMenuBadge>{badges[area.href]}</SidebarMenuBadge>}
                </SidebarMenuItem>
              );
            }
            const open = chosen[area.href] ?? (OPEN_BY_DEFAULT.includes(area.href) || current);
            return (
              <Collapsible
                key={area.href}
                asChild
                open={open}
                onOpenChange={(next) => setChosen((c) => ({ ...c, [area.href]: next }))}
                className="group/collapsible"
              >
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton
                      tooltip={area.label}
                      // Collapsed to icons the list can't show: widen the menu with the area open instead.
                      onClick={(event) => {
                        if (state === "collapsed" && !isMobile) {
                          event.preventDefault();
                          setChosen((c) => ({ ...c, [area.href]: true }));
                          setSidebarOpen(true);
                        }
                      }}
                      className={current ? "font-medium text-sidebar-accent-foreground" : ""}
                    >
                      <area.icon />
                      <span>{area.label}</span>
                      <ChevronRight className="ml-auto text-sidebar-foreground/50 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {area.pages.map((page, _, pages) => (
                        <SidebarMenuSubItem key={page.href}>
                          <SidebarMenuSubButton
                            asChild
                            isActive={currentPage(pathname, pages) === page.href}
                            className="data-[active=true]:bg-brand-soft data-[active=true]:font-medium data-[active=true]:text-primary"
                          >
                            <Link href={page.href} onClick={close}>
                              <span>{page.label}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

/** Reads the pathname, which suspends on routes with dynamic params (Cache Components). */
export function ActiveNavLinks({ badges }: { badges?: NavBadges }) {
  return <NavLinks pathname={usePathname()} badges={badges} />;
}
