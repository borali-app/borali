import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function supabaseServidor(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!url || !chave) {
    throw new Error("SUPABASE_URL e SUPABASE_SECRET_KEY precisam estar definidas");
  }
  return createClient(url, chave, { auth: { persistSession: false } });
}
