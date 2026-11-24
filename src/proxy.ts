// Optimistic check only: pages and server actions still call requireSession().
export { auth as proxy } from "@/auth";

export const config = {
  // Everything except: Auth.js routes, /api/sync (CRON_SECRET), the future /api/py
  // service, the login page and static assets.
  matcher: ["/((?!api/auth|api/sync|api/py|login|_next/static|_next/image|favicon.ico).*)"],
};
