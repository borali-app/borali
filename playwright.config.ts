import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

const output = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], { encoding: "utf-8" });
const supabase = JSON.parse(output.slice(output.indexOf("{")));
process.env.SUPABASE_URL = supabase.API_URL;
process.env.SUPABASE_SECRET_KEY = supabase.SECRET_KEY;
process.env.SUPABASE_PUBLISHABLE_KEY = supabase.PUBLISHABLE_KEY;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://localhost:3000",
    locale: "pt-BR",
    timezoneId: "America/Fortaleza",
  },
  projects: [{ name: "chromium", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command: "pnpm start",
    url: "http://localhost:3000",
    // Tests never reach the real extractor or the real map.
    env: {
      GEMINI_API_KEY: "",
      // Nor count visits in Umami.
      VERCEL_ENV: "",
      GOOGLE_PLACES_API_KEY: "",
      // Nor send emails.
      RESEND_API_KEY: "",
      // Only offered to the browser, which the tests replace.
      VAPID_PUBLIC_KEY: "test-vapid-key",
      VAPID_PRIVATE_KEY: "test-vapid-key",
      // Cloudflare's public test keys.
      TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
      TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    },
    reuseExistingServer: !process.env.CI,
  },
});
