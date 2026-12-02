import { LogOut } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/auth";
import { ActiveNavLinks, NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { reviewCount } from "@/features/review/queries";
import { SyncButton } from "@/features/sync/components/sync-button";
import { lastSyncAt } from "@/features/sync/queries";
import { requireSession } from "@/lib/session";

const syncedAt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

const badges = {
  "/transactions": (
    <Suspense>
      <ReviewBadge />
    </Suspense>
  ),
};

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link href="/" className="px-2 py-1 text-base font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
          dnheiro<span className="text-primary">.</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <Suspense fallback={<NavLinks pathname={null} badges={badges} />}>
          <ActiveNavLinks badges={badges} />
        </Suspense>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <ThemeToggle />
          </SidebarMenuItem>
        </SidebarMenu>
        <Suspense>
          <SidebarAccount />
        </Suspense>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

async function SidebarAccount() {
  const session = await requireSession();
  const lastSync = await lastSyncAt();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SyncButton lastSync={lastSync ? syncedAt.format(lastSync) : "nunca"} />
      </SidebarMenuItem>
      <SidebarMenuItem>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
        >
          <SidebarMenuButton type="submit" tooltip="Sair">
            <LogOut />
            <span className="truncate">Sair · {session.user?.email}</span>
          </SidebarMenuButton>
        </form>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

async function ReviewBadge() {
  await requireSession();
  const count = await reviewCount();
  return count > 0 ? <span className="tabular-nums">{count}</span> : null;
}
