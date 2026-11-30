import { createClient } from "@supabase/supabase-js";
import { inject } from "vitest";

export function supabaseDeTeste() {
  return createClient(inject("supabaseUrl"), inject("supabaseSecretKey"), {
    auth: { persistSession: false },
  });
}
