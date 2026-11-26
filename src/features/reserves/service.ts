import "server-only";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, reserveMilestones } from "@/db/schema";
import { todayInSaoPaulo } from "@/lib/dates";
import { fetchLatestCdi } from "@/sources/bcb";
import { listReserves } from "./queries";
import { milestonesReached } from "./reserve";

/**
 * Records today as the date each milestone was first reached. Runs after anything that changes
 * what is in a reserve (sync of investments, manual amount, allocations, new milestones).
 */
export async function recordReachedMilestones(): Promise<number> {
  const reached = (await listReserves()).flatMap((r) => (r.archived ? [] : milestonesReached(r.milestones, r.gathered)));
  if (reached.length === 0) return 0;
  await db.update(reserveMilestones).set({ reachedOn: todayInSaoPaulo() }).where(inArray(reserveMilestones.id, reached));
  return reached.length;
}

/** Stores the Banco Central's latest CDI; on failure the last one stays (it only feeds estimates). */
export async function refreshCdi(): Promise<boolean> {
  const cdi = await fetchLatestCdi().catch(() => null);
  if (!cdi) return false;
  const values = { cdiAnnualBp: cdi.annualBp, cdiDate: cdi.date };
  await db.insert(appSettings).values(values).onConflictDoUpdate({ target: appSettings.id, set: values });
  return true;
}
