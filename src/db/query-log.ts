/** A request to Neon: one query, or a whole `db.batch`. Times in ms. */
export type Span = { start: number; end: number; queries: number };

export type Burst = {
  /** Requests sent: each one is a round trip. */
  requests: number;
  queries: number;
  /** Round trips one after another on the longest path: what the page waited for. */
  depth: number;
  /** From the first request out to the last answer in. */
  wallMs: number;
};

/** Summary of the requests of one page render, as spans in any order. */
export function summarizeBurst(spans: Span[]): Burst {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const depths: number[] = [];
  sorted.forEach((span, i) => {
    // A request waited for every one that answered before it went out (all of them started earlier).
    let deepest = 0;
    for (let j = 0; j < i; j++) if (sorted[j]!.end <= span.start) deepest = Math.max(deepest, depths[j]!);
    depths.push(deepest + 1);
  });
  return {
    requests: spans.length,
    queries: spans.reduce((n, s) => n + s.queries, 0),
    depth: Math.max(0, ...depths),
    wallMs: spans.length === 0 ? 0 : Math.max(...spans.map((s) => s.end)) - Math.min(...spans.map((s) => s.start)),
  };
}

/** Queries in a Neon HTTP body: `{ query }` or a batch `{ queries }`. */
export function countQueries(body: unknown): number {
  if (typeof body !== "string") return 1;
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === "object" && parsed !== null && "queries" in parsed && Array.isArray(parsed.queries) ? parsed.queries.length : 1;
  } catch {
    return 1;
  }
}

/** Quiet time that closes a burst: a page's requests come closer together than this. */
const IDLE_MS = 300;

/**
 * fetch for the Neon driver that logs, per burst of requests (one page render, roughly), how many
 * round trips it took and how deep they chained. Development only, behind DEBUG_QUERIES=1.
 */
export function loggingFetch(inner: typeof fetch): typeof fetch {
  let spans: Span[] = [];
  let inFlight = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    const { requests, queries, depth, wallMs } = summarizeBurst(spans);
    console.info(`[db] ${requests} req (${queries} queries), ${depth} in sequence, ${Math.round(wallMs)} ms`);
    spans = [];
  };

  return async (input, init) => {
    clearTimeout(timer);
    inFlight++;
    const start = performance.now();
    try {
      return await inner(input, init);
    } finally {
      spans.push({ start, end: performance.now(), queries: countQueries(init?.body) });
      if (--inFlight === 0) timer = setTimeout(flush, IDLE_MS);
    }
  };
}
