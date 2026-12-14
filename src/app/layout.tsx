import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import { Toaster } from "sonner";
import { cn } from "@/lib/utils";
import "./globals.css";

/**
 * Inter is the UI face: narrow, with tabular figures, so dense tables fit.
 * latin-ext matters: the UI is Albanian, and ë/ç appear in almost every label.
 *
 * Everything downstream reads --font-sans (`font-sans`). The PagaPRO wordmark
 * also draws in Inter; it reads --font-brand, defined in globals.css as an alias
 * of --font-sans so the font is loaded once.
 */
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-sans",
  display: "swap",
});

/**
 * Manrope is the display face: page titles and headline numbers only
 * (`font-display`). It carries the brand voice; Inter does the work.
 */
const manrope = Manrope({
  subsets: ["latin", "latin-ext"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "PagaPRO",
    template: "%s · PagaPRO",
  },
  description: "Platformë operative për punonjësit, pagat dhe dokumentet — Kosovo.",
  /** Static assets — avoids App Router `app/icon.svg` webpack chunk issues on Windows */
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      // Raster fallbacks for browsers that ignore SVG favicons.
      { url: "/favicon-32.png", type: "image/png", sizes: "32x32" },
      { url: "/favicon-16.png", type: "image/png", sizes: "16x16" },
      { url: "/favicon-48.png", type: "image/png", sizes: "48x48" },
      { url: "/app-icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/app-icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  // iOS has no manifest support for these: home-screen launches open full
  // screen with an opaque black status bar above the navy top bar.
  appleWebApp: {
    capable: true,
    title: "PagaPRO",
    statusBarStyle: "black",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Matches the navy top bar, so the phone status bar and browser chrome blend into it.
  themeColor: "#0B1220",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="sq"
      className={cn(inter.variable, manrope.variable, inter.className)}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-background font-sans antialiased">
        {children}
        <Toaster richColors closeButton position="top-center" />
      </body>
    </html>
  );
}
