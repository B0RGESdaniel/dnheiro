import { ColorDot } from "@/components/color-dot";

/** The account's name with its color as a dot beside it; the text keeps the normal color. */
export function AccountName({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className ?? ""}`}>
      <ColorDot color={color} className="size-2.5" />
      <span className="truncate">{name}</span>
    </span>
  );
}
