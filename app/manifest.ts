import type { MetadataRoute } from "next";

// Installed as an app, Second Brain opens in its own window without browser bars.
// On the desktop the header takes the place of the title bar (window-controls-overlay).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Second Brain",
    short_name: "Second Brain",
    description: "Dein persönlicher Ort für Wissen, neue Verbindungen und eigene Lernpfade.",
    lang: "de",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
