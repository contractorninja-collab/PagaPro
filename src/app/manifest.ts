import type { MetadataRoute } from "next";

/**
 * Makes PagaPRO installable: "Add to Home screen" on Android and iOS opens it
 * full screen, without the browser bar, like an app. No service worker — the
 * app is always online and payroll data is never cached on the device.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/paneli",
    name: "PagaPRO",
    short_name: "PagaPRO",
    description: "Punonjësit, pagat, pushimet dhe dokumentet — Kosovë.",
    lang: "sq",
    start_url: "/paneli",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F4F7FB",
    theme_color: "#0B1220",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
