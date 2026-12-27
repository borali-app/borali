import { SerwistProvider } from "@serwist/turbopack/react";
import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { OfflineNotice } from "./offline-notice";

export const metadata: Metadata = {
  applicationName: "Borali",
  title: {
    default: "Borali",
    template: "%s | Borali",
  },
  description: "Agenda cultural da sua cidade.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Borali",
  },
  icons: {
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#E8590C",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body>
        {/* Reloading whenever the connection comes back would lose a half-filled form: OfflineNotice reloads only copies. */}
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false}>
          <Suspense>
            <OfflineNotice />
          </Suspense>
          {children}
        </SerwistProvider>
      </body>
    </html>
  );
}
