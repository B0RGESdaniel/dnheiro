/** The "d." mark: a light lowercase d and the blue dot (DESIGN.md colors, hex so `ImageResponse` can draw it too). */
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <g transform="translate(-0.5 -0.25)">
        <ellipse cx="9.5" cy="14.5" rx="4.6" ry="5" fill="none" stroke="#ededef" strokeWidth="2.6" />
        <rect x="12.8" y="3.5" width="2.6" height="17.3" rx="1.3" fill="#ededef" />
        <circle cx="19.6" cy="19.2" r="1.8" fill="#4c7dff" />
      </g>
    </svg>
  );
}
