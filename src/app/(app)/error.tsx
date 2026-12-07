"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

// Next.js requires a default export for route special files.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <div className="max-w-prose space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Não deu para carregar esta página</h1>
        <p className="text-sm text-muted-foreground">
          Pode ser a conexão com o banco de dados. Seus dados não foram alterados; tente de novo em alguns segundos.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => retry()}>Tentar de novo</Button>
        <Button variant="outline" asChild>
          <Link href="/">Ir para o mês</Link>
        </Button>
      </div>
      {digest && <p className="font-mono text-xs text-muted-foreground">Código do erro: {digest}</p>}
    </div>
  );
}
