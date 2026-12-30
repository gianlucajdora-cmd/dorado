import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ExpireVideos } from "@/components/expire-videos";
import { TabBar } from "@/components/tab-bar";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Dorado", template: "%s · Dorado" },
  description: "Browse films and series and play them through your own add-on.",
  applicationName: "Dorado",
  appleWebApp: { capable: true, title: "Dorado", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  // Stream hosts must not learn which title page a request came from.
  referrer: "same-origin",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#160a1b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="bg-ink font-sans text-text antialiased">
        <main className="mx-auto max-w-6xl pb-[calc(6rem+env(safe-area-inset-bottom))]">{children}</main>
        <TabBar />
        <ExpireVideos />
      </body>
    </html>
  );
}
