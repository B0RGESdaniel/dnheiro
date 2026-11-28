"use client";

import { useState, useTransition } from "react";
import { markReviewed } from "../actions";

/** Confirms the transactions on screen as they are (never ones a sync brought meanwhile). */
export function ReviewAllButton({ ids }: { ids: string[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await markReviewed(ids);
            setError(result.ok ? null : result.message);
          })
        }
        className="btn-primary shrink-0"
      >
        Marcar {ids.length === 1 ? "como revisada" : `as ${ids.length} como revisadas`}
      </button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </>
  );
}
