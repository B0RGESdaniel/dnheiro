import { z } from "zod";
import { syncConnectedAccounts } from "@/features/sync/sync";
import type { SyncState } from "@/features/sync/state";
import { requireSession } from "@/lib/session";
import { pluggySource } from "@/sources/pluggy/source";

/** Pluggy sync across every account plus the auto-links; the Hobby plan caps at 300s. */
export const maxDuration = 300;

const body = z.object({ intent: z.enum(["preview", "sync"]) });

/**
 * Manual sync from the Dados page. A route handler rather than a server action so the client
 * can cancel it: aborting the fetch aborts `request.signal`, and the sync stops between accounts.
 */
export async function POST(request: Request): Promise<Response> {
  await requireSession();
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ status: "error", message: "Dados inválidos" } satisfies SyncState, { status: 400 });
  if (!pluggySource.isConfigured()) {
    return Response.json({ status: "error", message: "Pluggy não configurada" } satisfies SyncState);
  }

  const dryRun = input.data.intent !== "sync";
  let state: SyncState;
  try {
    const run = await syncConnectedAccounts({ dryRun, signal: request.signal });
    state =
      run.accounts.length === 0 && !run.cancelled
        ? { status: "error", message: "Nenhuma conta conectada ao Open Finance" }
        : { status: dryRun ? "preview" : "done", run };
  } catch (error) {
    state = { status: "error", message: error instanceof Error ? error.message : "Erro ao falar com a Pluggy" };
  }
  return Response.json(state);
}
