import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { env } from "@/lib/env";

function isAllowed(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase() === env.ALLOWED_EMAIL;
}

// AUTH_SECRET, AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are read from the environment.
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  // Single user: no adapter, the session lives in an encrypted JWT cookie.
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider === "google" && profile?.email_verified === true && isAllowed(profile.email);
    },
    // Used by proxy.ts. Re-checks the email so changing ALLOWED_EMAIL revokes old sessions.
    authorized({ auth }) {
      return isAllowed(auth?.user?.email);
    },
  },
});
