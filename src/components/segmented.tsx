import Link from "next/link";

export type SegmentedItem = { key: string; label: string; href: string | null; selected: boolean; off?: string };

/** Links styled as a segmented control (DESIGN.md): sunken track, the selected one Raised with Ink text, as the Tabs. An item without href is shown off, with why. */
export function Segmented({ label, items, className }: { label: string; items: SegmentedItem[]; className?: string }) {
  const item = "relative inline-flex h-7 items-center rounded-md px-3 text-caption whitespace-nowrap max-sm:after:absolute max-sm:after:-inset-y-2 max-sm:after:inset-x-0";
  return (
    <nav aria-label={label} className={`inline-flex w-fit items-center rounded-lg border border-border bg-sunken p-0.5 ${className ?? ""}`}>
      {items.map((i) =>
        i.href === null ? (
          <span key={i.key} aria-disabled="true" className={`${item} text-faint`} title={i.off}>
            {i.label}
            {i.off && <span className="sr-only"> ({i.off})</span>}
          </span>
        ) : (
          <Link
            key={i.key}
            href={i.href}
            scroll={false}
            aria-current={i.selected ? "true" : undefined}
            className={`${item} ${i.selected ? "bg-muted text-foreground" : "text-soft hover:text-foreground"}`}
          >
            {i.label}
          </Link>
        ),
      )}
    </nav>
  );
}
