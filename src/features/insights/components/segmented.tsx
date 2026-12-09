import Link from "next/link";

/** Links styled as a segmented control (as Contas' period); an item without href is shown off, with why. */
export function Segmented({ label, items }: { label: string; items: { key: string; label: string; href: string | null; selected: boolean; off?: string }[] }) {
  return (
    <nav aria-label={label} className="inline-flex rounded-lg border border-border bg-sunken p-0.5 text-xs">
      {items.map((i) =>
        i.href === null ? (
          <span key={i.key} className="rounded-md px-2.5 py-0.5 text-faint" title={i.off}>
            {i.label}
          </span>
        ) : (
          <Link
            key={i.key}
            href={i.href}
            scroll={false}
            aria-current={i.selected ? "true" : undefined}
            className={`rounded-md px-2.5 py-0.5 ${i.selected ? "bg-card text-foreground shadow-sm" : "text-soft hover:text-foreground"}`}
          >
            {i.label}
          </Link>
        ),
      )}
    </nav>
  );
}
