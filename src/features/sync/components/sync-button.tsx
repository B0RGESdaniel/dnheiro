"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import type { SyncState } from "../state";

type Status = { kind: "idle" } | { kind: "running" } | { kind: "done"; added: number } | { kind: "error"; message: string };

/** A sync without the preview (repeating a sync never duplicates), and the note under its label. */
function useSync(lastSync: string) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const running = status.kind === "running";

  async function sync() {
    setStatus({ kind: "running" });
    try {
      const response = await fetch("/api/data/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ intent: "sync" }),
      });
      const state = (await response.json()) as SyncState;
      if (state.status === "error") {
        setStatus({ kind: "error", message: state.message });
      } else if (state.status === "done") {
        setStatus({ kind: "done", added: state.run.accounts.reduce((n, a) => n + a.newCount, 0) });
        router.refresh();
      }
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "Erro ao sincronizar" });
    }
  }

  const note =
    status.kind === "done"
      ? `${status.added === 0 ? "nada novo" : status.added === 1 ? "1 nova" : `${status.added} novas`} · ${lastSync}`
      : status.kind === "error"
        ? "falhou · detalhes em Ajustes"
        : `última: ${lastSync}`;

  return { status, running, note: running ? "trazendo o que for novo" : note, sync };
}

/**
 * Syncs right from the menu, without the preview. The preview, cancelling and the per-bank details stay in Ajustes.
 */
export function SyncButton({ lastSync }: { lastSync: string }) {
  const { status, running, note, sync } = useSync(lastSync);
  return (
    <SidebarMenuButton
      type="button"
      onClick={sync}
      disabled={running}
      aria-busy={running}
      tooltip={status.kind === "error" ? status.message : "Sincronizar Open Finance"}
      title={status.kind === "error" ? status.message : undefined}
      className="h-auto disabled:opacity-100"
    >
      <RefreshCw className={running ? "animate-spin motion-reduce:animate-none" : ""} />
      <span className="flex flex-col leading-tight">
        <span>{running ? "Sincronizando…" : "Sincronizar"}</span>
        <span role="status" className={`text-xs ${status.kind === "error" ? "text-negative" : "text-muted-foreground"}`}>
          {note}
        </span>
      </span>
    </SidebarMenuButton>
  );
}

/** The same sync as a row of the phone's Mais sheet: the label on the left, the note on the right. */
export function SyncRow({ lastSync, className }: { lastSync: string; className: string }) {
  const { status, running, note, sync } = useSync(lastSync);
  return (
    <button type="button" onClick={sync} disabled={running} aria-busy={running} className={`${className} disabled:opacity-100`}>
      <RefreshCw className={running ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden />
      {running ? "Sincronizando…" : "Sincronizar"}
      <span role="status" className={`ml-auto truncate text-[13px] ${status.kind === "error" ? "text-negative" : "text-muted-foreground"}`}>
        {note}
      </span>
    </button>
  );
}
