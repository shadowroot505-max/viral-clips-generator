import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ViralHooks - AI Shorts Generator",
    short_name: "ViralHooks",
    description: "AI-powered tool to extract viral 9:16 clips from your long videos.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#eab308",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
