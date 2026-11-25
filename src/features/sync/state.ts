import type { SyncRun } from "./sync";

export type SyncIntent = "preview" | "sync";

export type SyncState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "preview" | "done"; run: SyncRun };
