import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { env } from "@/lib/env";

/** Server-side guard for layouts, pages and server actions. */
export async function requireSession() {
  // auth() doesn't stop the prerender, and the database driver behind every guarded query draws
  // random values: suspend here so all of it runs at request time (resolves at once in requests).
  await io();
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!session || email !== env.ALLOWED_EMAIL) redirect("/login");
  return session;
}
