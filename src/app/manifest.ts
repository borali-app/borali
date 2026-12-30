import type { MetadataRoute } from "next";
import { BRAND_COLOR, PAGE_COLOR } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Borali",
    short_name: "Borali",
    description: "Agenda cultural da sua cidade.",
    lang: "pt-BR",
    // The start used to be /natal, which then identified the app: with another id, phones would take it for a new one.
    id: "/natal",
    start_url: "/",
    display: "standalone",
    background_color: PAGE_COLOR,
    theme_color: BRAND_COLOR,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
