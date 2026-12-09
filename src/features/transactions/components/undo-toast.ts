"use client";

import { toast } from "sonner";
import { undoTransactionChange } from "../actions";
import type { UndoSnapshot } from "../undo";

/** How long a change can be undone from its toast. Hovering pauses it. */
const UNDO_WINDOW_MS = 8000;

/**
 * Reports a change with a "Desfazer" that puts it back (when there is a snapshot). Only the
 * latest toast shows, so only the latest change can be undone.
 */
export function toastWithUndo({
  title,
  description,
  undo,
  onUndone,
}: {
  title: string;
  description?: string;
  undo: UndoSnapshot | null;
  /** Resets client state the change had set ahead of the server. */
  onUndone?: () => void;
}) {
  toast(title, {
    description,
    duration: UNDO_WINDOW_MS,
    action: undo ? { label: "Desfazer", onClick: () => void run(undo) } : undefined,
  });

  async function run(snapshot: UndoSnapshot) {
    const result = await undoTransactionChange(snapshot);
    if (!result.ok) {
      toast.error(result.message, { description: result.description, duration: UNDO_WINDOW_MS });
      return;
    }
    onUndone?.();
    toast("Alteração desfeita", { duration: 3000 });
  }
}
