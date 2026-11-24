import "server-only";
import { db } from "@/db";
import { categoryRules } from "@/db/schema";
import { compileRules, type CompiledRule } from "./engine";

export async function loadCompiledRules(): Promise<CompiledRule[]> {
  return compileRules(await db.select().from(categoryRules));
}
