import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/auth";
import { requireSession } from "@/lib/session";

const NAV = [
  { href: "/", label: "Mês" },
  { href: "/transactions", label: "Transações" },
  { href: "/net-worth", label: "Patrimônio" },
  { href: "/import", label: "Importar" },
  { href: "/categories", label: "Categorias" },
  { href: "/accounts", label: "Contas e cartões" },
] as const;

// Static shell; the session is read inside Suspense boundaries (Cache Components).
// Each page guards its own data with requireSession().
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-zinc-200">
        <nav className="mx-auto flex w-full max-w-5xl items-center gap-6 px-6 py-3 text-sm">
          <span className="font-semibold">dnheiro</span>
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="text-zinc-600 hover:text-zinc-900">
              {item.label}
            </Link>
          ))}
          <Suspense>
            <UserMenu />
          </Suspense>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}

async function UserMenu() {
  const session = await requireSession();
  return (
    <form
      className="ml-auto flex items-center gap-3"
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/login" });
      }}
    >
      <span className="text-zinc-500">{session.user?.email}</span>
      <button type="submit" className="text-zinc-600 hover:text-zinc-900">
        Sair
      </button>
    </form>
  );
}
