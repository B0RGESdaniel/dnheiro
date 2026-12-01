/**
 * A user-picked color as a dot beside a name (account, category, motivo, tag); the text keeps the normal color.
 * A hairline ring keeps any color visible on both themes (a near-black card on the dark canvas); hollow without one.
 */
export function ColorDot({ color, className = "size-2.5" }: { color: string | null | undefined; className?: string }) {
  return (
    <span
      aria-hidden
      className={`shrink-0 rounded-full ${color ? "ring-1 ring-foreground/15 ring-inset" : "border border-faint"} ${className}`}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}
