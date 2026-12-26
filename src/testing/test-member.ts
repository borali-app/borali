import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { inject } from "vitest";

export function anonymousSupabase(): SupabaseClient {
  return createClient(inject("supabaseUrl"), inject("supabasePublishableKey"), {
    auth: { persistSession: false },
  });
}

export function testEmail(): string {
  return `pessoa-${randomUUID()}@exemplo.com`;
}

export async function invite(
  admin: SupabaseClient,
  { email = testEmail(), role = "curator", cities = [] }: {
    email?: string;
    role?: "admin" | "curator";
    cities?: { id: number }[];
  },
): Promise<string> {
  const { error } = await admin.from("member").insert({ email, role });
  if (error) throw error;
  if (cities.length > 0) {
    const { error: citiesError } = await admin
      .from("member_city")
      .insert(cities.map((city) => ({ email, city_id: city.id })));
    if (citiesError) throw citiesError;
  }
  return email;
}

export async function signInAs(email: string): Promise<SupabaseClient> {
  const supabase = anonymousSupabase();
  const password = randomUUID();
  const { error: signUpError } = await supabase.auth.signUp({ email, password });
  if (signUpError) throw signUpError;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return supabase;
}

export async function signedInMember(
  admin: SupabaseClient,
  invitation: Parameters<typeof invite>[1],
): Promise<{ email: string; supabase: SupabaseClient }> {
  const email = await invite(admin, invitation);
  return { email, supabase: await signInAs(email) };
}
