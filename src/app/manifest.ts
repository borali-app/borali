import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Borali",
    short_name: "Borali",
    description: "Agenda cultural da sua cidade.",
    lang: "pt-BR",
    start_url: "/natal",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#E8590C",
    icons: [
      { src: "/icones/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icones/icone-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
