import type { SupabaseClient } from "@supabase/supabase-js";
import { PermissionDenied } from "./create-event";
import type { Producer } from "./producers";

/** With a message for the Curator. */
export class InvalidAccount extends Error {}

const RLS_DENIED = "42501";
const ALREADY_EXISTS = "23505";

/** From then on, the person signs in with this email and edits the Producer's page. */
export async function inviteProducerAccount({
  supabase,
  producerId,
  email,
}: {
  supabase: SupabaseClient;
  producerId: number;
  email: string;
}): Promise<void> {
  const invited = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invited)) throw new InvalidAccount("Informe um e-mail válido.");
  const { error } = await supabase.from("producer_account").insert({ producer_id: producerId, email: invited });
  // Inviting again changes nothing.
  if (error && error.code !== ALREADY_EXISTS) throw error.code === RLS_DENIED ? new PermissionDenied() : error;
}

/** Takes effect at once, even with a session open. */
export async function removeProducerAccount({
  supabase,
  producerId,
  email,
}: {
  supabase: SupabaseClient;
  producerId: number;
  email: string;
}): Promise<void> {
  const { error } = await supabase
    .from("producer_account")
    .delete()
    .eq("producer_id", producerId)
    .eq("email", email.trim().toLowerCase());
  if (error) throw error.code === RLS_DENIED ? new PermissionDenied() : error;
}

/** The emails invited to a Producer's page. */
export async function listProducerAccounts({
  supabase,
  producerId,
}: {
  supabase: SupabaseClient;
  producerId: number;
}): Promise<string[]> {
  const { data, error } = await supabase
    .from("producer_account")
    .select("email")
    .eq("producer_id", producerId)
    .order("email");
  if (error) throw error;
  return data.map(({ email }) => email as string);
}

/** The Producers the signed-in person was invited to take care of: a Curator does not get those of their Cities. */
export async function listOwnProducers({ supabase }: { supabase: SupabaseClient }): Promise<Producer[]> {
  const { data: claims } = await supabase.auth.getClaims();
  const email = claims?.claims.email?.toLowerCase();
  if (!email) return [];
  const { data, error } = await supabase
    .from("producer")
    .select("id, name, company, socials, verified, city!inner(slug), producer_account!inner(email)")
    .eq("producer_account.email", email)
    .order("name")
    .overrideTypes<(Omit<Producer, "city"> & { city: { slug: string } })[], { merge: false }>();
  if (error) throw error;
  return data.map(({ id, name, company, socials, verified, city }) => ({ id, name, company, socials, verified, city: city.slug }));
}
