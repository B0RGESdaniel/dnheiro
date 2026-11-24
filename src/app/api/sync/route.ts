import { hasBearerToken } from "@/lib/bearer";
import { env } from "@/lib/env";

/**
 * Scheduled sync entry point (e.g. a Vercel Schedule calling it with CRON_SECRET).
 * Outside the auth proxy: it authenticates itself with the bearer token.
 * Stub until the Pluggy source is implemented.
 */
async function handle(request: Request): Promise<Response> {
  if (!hasBearerToken(request.headers.get("authorization"), env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ error: "not_implemented", message: "Sincronização com a Pluggy ainda não implementada" }, { status: 501 });
}

export { handle as GET, handle as POST };
