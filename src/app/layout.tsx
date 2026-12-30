import { SerwistProvider } from "@serwist/turbopack/react";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BRAND_COLOR } from "@/lib/theme";
import { fontVariables } from "./fonts";
import "./globals.css";
import { OfflineNotice } from "./offline-notice";
import { UsageCount } from "./usage-count";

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
  themeColor: BRAND_COLOR,
};

/** Not a secret: every visitor's browser sends it. */
const UMAMI_WEBSITE_ID = "7e80096f-a7f0-443b-8f25-f0fd595a47d6";

export default function RootLayout({ children }: LayoutProps<"/">) {
  // Development, tests and previews are not counted.
  const website = process.env.VERCEL_ENV === "production" ? UMAMI_WEBSITE_ID : null;
  return (
    <html lang="pt-BR" className={fontVariables}>
      <body>
        {/* Reloading whenever the connection comes back would lose a half-filled form: OfflineNotice reloads only copies. */}
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false}>
          <Suspense>
            <OfflineNotice />
            {website && <UsageCount website={website} />}
          </Suspense>
          {children}
          <footer>
            <Link href="/privacidade" prefetch={false}>
              Política de privacidade
            </Link>{" "}
            ·{" "}
            <Link href="/termos" prefetch={false}>
              Termos de uso
            </Link>
          </footer>
        </SerwistProvider>
      </body>
    </html>
  );
}
