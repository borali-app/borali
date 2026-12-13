import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { inject } from "vitest";

export function supabaseAnonimo(): SupabaseClient {
  return createClient(inject("supabaseUrl"), inject("supabasePublishableKey"), {
    auth: { persistSession: false },
  });
}

export function emailDeTeste(): string {
  return `pessoa-${randomUUID()}@exemplo.com`;
}

export async function convidar(
  admin: SupabaseClient,
  { email = emailDeTeste(), papel = "curador", cidades = [] }: {
    email?: string;
    papel?: "admin" | "curador";
    cidades?: { id: number }[];
  },
): Promise<string> {
  const { error } = await admin.from("membro").insert({ email, papel });
  if (error) throw error;
  if (cidades.length > 0) {
    const { error: erroCidades } = await admin
      .from("membro_cidade")
      .insert(cidades.map((cidade) => ({ email, cidade_id: cidade.id })));
    if (erroCidades) throw erroCidades;
  }
  return email;
}

export async function entrarComo(email: string): Promise<SupabaseClient> {
  const supabase = supabaseAnonimo();
  const senha = randomUUID();
  const { error: erroCadastro } = await supabase.auth.signUp({ email, password: senha });
  if (erroCadastro) throw erroCadastro;
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) throw error;
  return supabase;
}

export async function membroQueEntrou(
  admin: SupabaseClient,
  convite: Parameters<typeof convidar>[1],
): Promise<{ email: string; supabase: SupabaseClient }> {
  const email = await convidar(admin, convite);
  return { email, supabase: await entrarComo(email) };
}
