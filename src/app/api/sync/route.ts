import { syncConnectedAccounts } from "@/features/sync/sync";
import { hasBearerToken } from "@/lib/bearer";
import { env } from "@/lib/env";
import { pluggySource } from "@/sources/pluggy/source";

/** Pluggy sync across every account plus the auto-links; the Hobby plan caps at 300s. */
export const maxDuration = 300;

/**
 * Scheduled sync entry point (e.g. a daily Vercel Schedule calling it with CRON_SECRET).
 * Outside the auth proxy: it authenticates itself with the bearer token.
 */
async function handle(request: Request): Promise<Response> {
  if (!hasBearerToken(request.headers.get("authorization"), env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!pluggySource.isConfigured()) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  const { accounts: results, linkedPayments, pairedTransfers, linkedRecurring, investments } = await syncConnectedAccounts({
    dryRun: false,
  });
  const failed = results.filter((r) => r.error).length + (investments?.error ? 1 : 0);
  return Response.json(
    {
      linkedPayments,
      pairedTransfers,
      linkedRecurring,
      investments,
      accounts: results.map(({ accountName, newCount, existingCount, bills, error }) => ({
        accountName,
        newCount,
        existingCount,
        bills,
        error,
      })),
    },
    { status: failed > 0 ? 207 : 200 },
  );
}

export { handle as GET, handle as POST };
