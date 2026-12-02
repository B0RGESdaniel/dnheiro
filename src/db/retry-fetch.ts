/** Extra tries after the first, for a read whose connection dropped. */
const RETRIES = 2;
const BACKOFF_MS = 100;

/**
 * Whether a Neon HTTP request body (`{ query }` or a batch `{ queries }`) only reads. Only those
 * are safe to resend: a dropped connection doesn't tell whether a write already went through.
 */
export function isReadOnlyBody(body: unknown): boolean {
  if (typeof body !== "string") return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return false;
  }
  if (typeof parsed !== "object" || parsed === null) return false;
  const queries = "queries" in parsed && Array.isArray(parsed.queries) ? parsed.queries : [parsed];
  return (
    queries.length > 0 &&
    queries.every(
      (q: unknown) =>
        typeof q === "object" && q !== null && "query" in q && typeof q.query === "string" && /^\s*select\b/i.test(q.query),
    )
  );
}

/**
 * fetch for the Neon driver that resends reads on a network failure. Many queries at once (a page
 * plus the sidebar's review count, refreshed after each action) sometimes get ECONNRESET.
 */
export async function retryingFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const tries = isReadOnlyBody(init?.body) ? RETRIES + 1 : 1;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(input, init);
    } catch (error) {
      // fetch rejects (rather than resolving with an error status) only for network failures.
      if (attempt >= tries || init?.signal?.aborted) throw error;
      await new Promise((resolve) => setTimeout(resolve, BACKOFF_MS * attempt));
    }
  }
}
