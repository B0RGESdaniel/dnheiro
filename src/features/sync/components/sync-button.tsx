"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import type { SyncState } from "../state";

type Status = { kind: "idle" } | { kind: "running" } | { kind: "done"; added: number } | { kind: "error"; message: string };

/**
 * Syncs right from the menu, without the preview (repeating a sync never duplicates). The preview,
 * cancelling and the per-bank details stay in Ajustes › Sincronizar e importar.
 */
export function SyncButton({ lastSync }: { lastSync: string }) {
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
        <span role="status" className={`text-xs ${status.kind === "error" ? "text-negative" : "text-sidebar-foreground/60"}`}>
          {running ? "trazendo o que for novo" : note}
        </span>
      </span>
    </SidebarMenuButton>
  );
}
