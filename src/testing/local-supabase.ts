import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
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

  // Rows left behind add up: lists stop at 1,000 rows, and the jobs go through every Recurrence.
  return () => removeTestData(status.API_URL, status.SECRET_KEY);
}

/** Only what the tests generate (createCity, testEmail), and always in the local Supabase. */
async function removeTestData(url: string, key: string): Promise<void> {
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  for (;;) {
    const { data: cities, error } = await supabase.from("city").select("id").like("slug", "city-________-____-%").limit(200);
    if (error) throw error;
    if (cities.length === 0) break;
    const ids = cities.map((city) => city.id);
    for (const table of ["push_subscription", "event", "collected_post", "producer", "source_profile", "venue", "region"]) {
      const { error } = await supabase.from(table).delete().in("city_id", ids);
      if (error) throw error;
    }
    const { error: cityError } = await supabase.from("city").delete().in("id", ids);
    if (cityError) throw cityError;
  }
  const { error } = await supabase.from("member").delete().like("email", "pessoa-________-____-%@exemplo.com");
  if (error) throw error;
}
