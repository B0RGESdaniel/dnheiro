import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  const icons = ["192", "512"].flatMap((size) =>
    (["any", "maskable"] as const).map((purpose) => ({ src: `/pwa-icon/${size}`, sizes: `${size}x${size}`, type: "image/png", purpose })),
  );
  return {
    name: "dnheiro",
    short_name: "dnheiro",
    description: "Finanças pessoais",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0b0b0c",
    theme_color: "#0b0b0c",
    icons,
  };
}
