import { textOn } from "@/lib/palette";

/** The account's name as a solid pill in its color, the text black or white, whichever reads on it. */
export function AccountName({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span
      className={`inline-flex max-w-full min-w-0 items-center rounded-full px-2 leading-5 font-medium ${className ?? ""}`}
      style={{ backgroundColor: color, color: textOn(color) === "black" ? "#0a0a0a" : "#ffffff" }}
    >
      <span className="truncate">{name}</span>
    </span>
  );
}
