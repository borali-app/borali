import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { inject } from "vitest";
import { testSupabase } from "./test-supabase";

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
  // By link, as in the app, but without asking for it: that would go through the captcha.
  const { data, error: linkError } = await testSupabase().auth.admin.generateLink({ type: "magiclink", email });
  if (linkError) throw linkError;
  // The first link of a new account is of another type.
  const { hashed_token, verification_type } = data.properties;
  const { error } = await supabase.auth.verifyOtp({ token_hash: hashed_token, type: verification_type });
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
