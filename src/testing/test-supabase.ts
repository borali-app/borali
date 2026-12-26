import { createClient } from "@supabase/supabase-js";
import { inject } from "vitest";

export function testSupabase() {
  return createClient(inject("supabaseUrl"), inject("supabaseSecretKey"), {
    auth: { persistSession: false },
  });
}
