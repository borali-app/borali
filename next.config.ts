import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
// The local Supabase Storage is on plain HTTP.
const localSupabase = process.env.VERCEL ? "" : " http://127.0.0.1:* http://localhost:*";
const UMAMI = "https://gateway.umami.is";
const TURNSTILE = "https://challenges.cloudflare.com";

// Inline scripts stay allowed: Next.js needs them, and a nonce does not work with pages prerendered at build time.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${TURNSTILE}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // A Curator may give the flyer by URL, from any site.
  `img-src 'self' data: blob: https:${localSupabase}`,
  `connect-src 'self' ${UMAMI}${isDev ? " ws:" : ""}`,
  `frame-src ${TURNSTILE}`,
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  // Signing in with Google goes through Supabase.
  "form-action 'self' https://*.supabase.co https://accounts.google.com",
  "frame-ancestors 'none'",
].join("; ");

// The service worker fetches the pages' images itself, under its own policy.
const serviceWorkerPolicy = `default-src 'self'; connect-src 'self' https:${localSupabase}; object-src 'none'`;

const nextConfig: NextConfig = {
  redirects: async () => [
    {
      // The address before the domain. The scheduled jobs may be called on it, and they do not follow redirects; nor
      // may the service worker's script be one.
      source: "/:path((?!api/|serwist/).*)",
      has: [{ type: "host", value: "borali-pied\\.vercel\\.app" }],
      destination: "https://www.eiborali.com.br/:path",
      permanent: true,
    },
  ],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      ],
    },
    { source: "/serwist/:path*", headers: [{ key: "Content-Security-Policy", value: serviceWorkerPolicy }] },
  ],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Up to 4 MB of images in "paste post link"; Vercel cuts requests at 4.5 MB.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default withSerwist(nextConfig);
