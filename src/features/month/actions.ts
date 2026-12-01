"use server";

import { cookies } from "next/headers";
import { isValidYearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { CLOSING_COOKIE } from "./closing";

/** Hides the month's closing from Início for good. */
export async function dismissClosing(month: string) {
  await requireSession();
  if (!isValidYearMonth(month)) return;
  (await cookies()).set(CLOSING_COOKIE, month, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 60 });
}
