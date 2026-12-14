import { Suspense } from "react";
import { syncedAt } from "@/components/app-sidebar";
import { MORE_ROW } from "@/components/more-row";
import { ActiveTabBar, TabBar } from "@/components/tab-bar";
import { PrivacyRow } from "@/features/privacy/components/privacy-toggle";
import { reviewCount } from "@/features/review/queries";
import { SyncRow } from "@/features/sync/components/sync-button";
import { lastSyncAt } from "@/features/sync/queries";
import { requireSession } from "@/lib/session";

/** The phone's tab bar with what it streams from the server: Início's review count and the last sync. */
export function AppTabBar() {
  const badge = (
    <Suspense>
      <ReviewBadge />
    </Suspense>
  );
  const extras = (
    <>
      <PrivacyRow className={MORE_ROW} />
      <Suspense fallback={<SyncRow lastSync="…" className={MORE_ROW} />}>
        <MoreSync />
      </Suspense>
    </>
  );
  return (
    <Suspense fallback={<TabBar pathname={null} badge={badge} extras={extras} />}>
      <ActiveTabBar badge={badge} extras={extras} />
    </Suspense>
  );
}

async function MoreSync() {
  await requireSession();
  const lastSync = await lastSyncAt();
  return <SyncRow lastSync={lastSync ? syncedAt.format(lastSync) : "nunca"} className={MORE_ROW} />;
}

async function ReviewBadge() {
  await requireSession();
  const count = await reviewCount();
  return count > 0 ? (
    <span className="absolute top-1 left-[calc(50%+0.25rem)] grid h-4.5 min-w-4.5 place-items-center rounded-full border-2 border-background bg-primary px-1 text-[11px] leading-none font-semibold text-primary-foreground tabular-nums">
      {count > 99 ? "99+" : count}
    </span>
  ) : null;
}
