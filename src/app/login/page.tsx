import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth, signIn } from "@/auth";

const ERROR_MESSAGES: Record<string, string> = {
  AccessDenied: "Este e-mail não tem acesso.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-6 text-center">
        <h1 className="text-2xl font-semibold">dnheiro</h1>
        <Suspense>
          <LoginStatus searchParams={searchParams} />
        </Suspense>
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
          >
            Entrar com Google
          </button>
        </form>
      </div>
    </main>
  );
}

async function LoginStatus({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  if (await auth()) redirect("/");

  const { error } = await searchParams;
  if (typeof error !== "string") return null;
  return (
    <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {ERROR_MESSAGES[error] ?? "Não foi possível entrar. Tente de novo."}
    </p>
  );
}
