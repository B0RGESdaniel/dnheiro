"use client";

import { useState, useTransition } from "react";

type Result = { ok: true } | { ok: false; message?: string; fieldErrors?: Partial<Record<string, string>> };

/** Runs a server action in a transition; keeps the first error it answers. */
export function useRun() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<Result>, onSuccess?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) onSuccess?.();
      else setError(result.message ?? Object.values(result.fieldErrors ?? {}).find(Boolean) ?? "Não foi possível salvar");
    });
  }
  return { pending, error, run };
}
