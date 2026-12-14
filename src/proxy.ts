// Optimistic check only: pages and server actions still call requireSession().
export { auth as proxy } from "@/auth";

export const config = {
  // Everything except: Auth.js routes, /api/sync (CRON_SECRET), the future /api/py
  // service, the login page, static assets and the icons and manifest (fetched without the session).
  matcher: ["/((?!api/auth|api/sync|api/py|login|_next/static|_next/image|icon.svg|apple-icon|pwa-icon|manifest.webmanifest).*)"],
};
