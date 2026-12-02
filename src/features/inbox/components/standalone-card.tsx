import type { ReactNode } from "react";

/** A card on top of the Inbox: a decision with no transaction to open. Title row (with a note on the right), then the content. */
export function InboxCard({ title, note, pending = false, children }: { title: string; note?: ReactNode; pending?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={`card space-y-2 ${pending ? "opacity-60" : ""}`}>
      <h2 className="flex items-baseline justify-between gap-2 text-[13px] font-medium text-soft">
        {title}
        {note && <span className="text-xs font-normal text-muted-foreground">{note}</span>}
      </h2>
      {children}
    </section>
  );
}
