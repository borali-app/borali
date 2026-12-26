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
    env: { GEMINI_API_KEY: "", GOOGLE_PLACES_API_KEY: "" },
    reuseExistingServer: !process.env.CI,
  },
});
