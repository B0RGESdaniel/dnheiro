import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Server actions that only read, so they have nothing to invalidate. */
const READ_ONLY = new Set([
  "getPaymentCandidates",
  "testPattern",
  "listProviderAccounts",
  "draftRecurring",
  "loadSplit",
]);

const FEATURES = join(__dirname, "..", "features");

function serverActionFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return serverActionFiles(path);
    if (!/\.tsx?$/.test(entry.name) || entry.name.includes(".test.")) return [];
    return readFileSync(path, "utf8").trimStart().startsWith('"use server"') ? [path] : [];
  });
}

/** Top-level functions of a file and their bodies (up to the next top-level function). */
function topLevelFunctions(source: string): { name: string; exported: boolean; body: string }[] {
  const starts = [...source.matchAll(/^(export )?async function (\w+)/gm)];
  return starts.map((m, i) => ({
    name: m[2]!,
    exported: !!m[1],
    body: source.slice(m.index, starts[i + 1]?.index ?? source.length),
  }));
}

describe("cache invalidation", () => {
  const files = serverActionFiles(FEATURES);

  it("finds the server actions", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(files.map((f) => [f.slice(FEATURES.length + 1), f]))("every action that writes invalidates: %s", (_, file) => {
    const fns = topLevelFunctions(readFileSync(file, "utf8"));
    const invalidating = new Set(fns.filter((f) => f.body.includes("invalidate(")).map((f) => f.name));
    // Calling a helper of the same file that invalidates counts too.
    const invalidates = (body: string) => body.includes("invalidate(") || [...invalidating].some((name) => body.includes(`${name}(`));
    const missing = fns.filter((f) => f.exported && !READ_ONLY.has(f.name) && !invalidates(f.body)).map((f) => f.name);
    expect(missing).toEqual([]);
  });

  it("a real sync expires the cache", () => {
    expect(readFileSync(join(FEATURES, "sync", "sync.ts"), "utf8")).toMatch(/expireTags\(/);
  });
});
