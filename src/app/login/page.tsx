import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth, signIn } from "@/auth";
import { Button } from "@/components/ui/button";

const ERROR_MESSAGES: Record<string, string> = {
  AccessDenied: "Este e-mail não tem acesso.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-6 text-center">
        <h1 className="text-2xl font-semibold"><span className="text-primary">dn</span>heiro</h1>
        <Suspense>
          <LoginStatus searchParams={searchParams} />
        </Suspense>
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <Button type="submit" className="w-full">
            Entrar com Google
          </Button>
        </form>
      </div>
    </main>
  );
}

async function LoginStatus({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  // auth() draws random values before reading the cookie: suspend first so it runs at request time.
  await io();
  if (await auth()) redirect("/");

  const { error } = await searchParams;
  if (typeof error !== "string") return null;
  return (
    <p className="rounded-md bg-negative-soft px-3 py-2 text-sm text-negative">
      {ERROR_MESSAGES[error] ?? "Não foi possível entrar. Tente de novo."}
    </p>
  );
}
