import { execFileSync } from "node:child_process";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    supabaseUrl: string;
    supabaseSecretKey: string;
    supabasePublishableKey: string;
  }
}

export default function setup(project: TestProject) {
  const output = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
    encoding: "utf-8",
  });
  const status = JSON.parse(output.slice(output.indexOf("{")));
  project.provide("supabaseUrl", status.API_URL);
  project.provide("supabaseSecretKey", status.SECRET_KEY);
  project.provide("supabasePublishableKey", status.PUBLISHABLE_KEY);
}
