import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/logo";

const sizes = ["192", "512"];

export function generateStaticParams() {
  return sizes.map((size) => ({ size }));
}

// Full-bleed canvas with the mark inside the maskable safe zone, so one image serves both `any` and `maskable`.
export async function GET(_request: Request, { params }: RouteContext<"/pwa-icon/[size]">) {
  const { size } = await params;
  if (!sizes.includes(size)) notFound();
  const side = Number(size);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b0b0c" }}>
        <LogoMark size={Math.round(side * 0.56)} />
      </div>
    ),
    { width: side, height: side },
  );
}
