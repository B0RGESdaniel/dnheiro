import Link from "next/link";
import { Suspense } from "react";
import { LogoMark } from "@/components/logo";
import { ActiveNavLinks, MoneyLinks, NavLinks, type MoneyLink } from "@/components/nav-links";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { cardHeadline, cardToPay } from "@/features/accounts/overview";
import { listBalances, listCardOverviews } from "@/features/accounts/overview-queries";
import { Money } from "@/features/privacy/components/money";
import { PrivacyToggle } from "@/features/privacy/components/privacy-toggle";
import { reviewCount } from "@/features/review/queries";
import { SyncButton } from "@/features/sync/components/sync-button";
import { lastSyncAt } from "@/features/sync/queries";
import { formatShortDate, todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export const syncedAt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

const badges = {
  "/": (
    <Suspense>
      <ReviewBadge />
    </Suspense>
  ),
};

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link href="/" aria-label="dnheiro" className="flex items-center gap-2 px-2 py-1 text-base font-semibold tracking-tight group-data-[collapsible=icon]:px-0">
          <LogoMark size={20} className="shrink-0" />
          <span className="group-data-[collapsible=icon]:hidden">dnheiro</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <Suspense fallback={<NavLinks menu="main" pathname={null} badges={badges} />}>
              <ActiveNavLinks menu="main" badges={badges} />
            </Suspense>
          </SidebarGroupContent>
        </SidebarGroup>
        <Suspense>
          <MoneyGroups />
        </Suspense>
      </SidebarContent>
      <SidebarFooter>
        <Suspense fallback={<NavLinks menu="footer" pathname={null} />}>
          <ActiveNavLinks menu="footer" />
        </Suspense>
        <SidebarMenu>
          <SidebarMenuItem>
            <PrivacyToggle />
          </SidebarMenuItem>
        </SidebarMenu>
        <Suspense>
          <SyncItem />
        </Suspense>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** The accounts with their balance and the cards with their bill; hidden when the menu shrinks to icons. */
async function MoneyGroups() {
  await requireSession();
  const [balances, cards] = await Promise.all([listBalances(), listCardOverviews()]);
  const today = todayInSaoPaulo();
  const accountLinks: MoneyLink[] = balances.map((b) => ({
    href: `/accounts?a=${b.id}`,
    name: b.name,
    color: b.color,
    amount: <Money cents={b.balance} />,
    negative: b.balance < 0,
  }));
  const cardLinks: MoneyLink[] = cards.map((card) => {
    const bill = cardHeadline(card, today);
    const due = bill.due ? ` · ${bill.status === "overdue" ? "venceu" : "vence"} ${formatShortDate(bill.due)}` : "";
    return {
      href: `/accounts?card=${card.id}`,
      name: card.name,
      color: card.color,
      sub: `${bill.status === "open" ? "fatura aberta" : "fechada"}${due}`,
      amount: <Money cents={bill.amount} />,
      negative: bill.status === "overdue",
    };
  });
  return (
    <>
      {accountLinks.length > 0 && (
        <MoneyGroup label="Contas" total={balances.reduce((s, b) => s + b.balance, 0)} links={accountLinks} />
      )}
      {cardLinks.length > 0 && <MoneyGroup label="Cartões" total={cards.reduce((s, c) => s + cardToPay(c), 0)} links={cardLinks} />}
    </>
  );
}

function MoneyGroup({ label, total, links }: { label: string; total: number; links: MoneyLink[] }) {
  return (
    <SidebarGroup className="py-1 group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel className="justify-between tabular-nums">
        {label}
        <span>
          R$ <Money cents={total} format="reais" />
        </span>
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <MoneyLinks links={links} />
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

async function SyncItem() {
  await requireSession();
  const lastSync = await lastSyncAt();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SyncButton lastSync={lastSync ? syncedAt.format(lastSync) : "nunca"} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

async function ReviewBadge() {
  await requireSession();
  const count = await reviewCount();
  return count > 0 ? <span className="tabular-nums">{count}</span> : null;
}
