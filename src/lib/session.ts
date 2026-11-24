import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { env } from "@/lib/env";

/** Server-side guard for layouts, pages and server actions. */
export async function requireSession() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!session || email !== env.ALLOWED_EMAIL) redirect("/login");
  return session;
}
