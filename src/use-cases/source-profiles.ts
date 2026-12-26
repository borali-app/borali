import type { SupabaseClient } from "@supabase/supabase-js";
import { PermissionDenied } from "./create-event";
import { normalizeProfile } from "./instagram";

export class InvalidProfile extends Error {}

export type ProfileState = "authorized" | "declined" | "paused";
export type SourceProfile = {
  id: number;
  username: string;
  state: ProfileState;
  collectedAt: string | null;
  failure: string | null;
  failedAt: string | null;
};

const RLS_DENIED = "42501";
const ALREADY_EXISTS = "23505";

export async function registerSourceProfile({
  supabase,
  city,
  username,
  state,
}: {
  supabase: SupabaseClient;
  city: string;
  username: string;
  state: "authorized" | "declined";
}): Promise<{ id: number }> {
  const profile = normalizeProfile(username);
  if (!profile) throw new InvalidProfile("Informe o @ do perfil.");
  const { data: row, error: cityError } = await supabase.from("city").select("id").eq("slug", city).maybeSingle();
  if (cityError) throw cityError;
  if (!row) throw new InvalidProfile("Cidade não encontrada.");

  const { data, error } = await supabase
    .from("source_profile")
    .insert({ city_id: row.id, username: profile, state })
    .select("id")
    .single();
  if (error?.code === ALREADY_EXISTS) throw new InvalidProfile(`@${profile} já é Perfil-fonte desta Cidade.`);
  if (error) throw error.code === RLS_DENIED ? new PermissionDenied() : error;
  return { id: data.id };
}

export async function changeProfileState({
  supabase,
  id,
  state,
}: {
  supabase: SupabaseClient;
  id: number;
  state: ProfileState;
}): Promise<void> {
  const { data, error } = await supabase.from("source_profile").update({ state }).eq("id", id).select("id");
  if (error) throw error;
  if (data.length === 0) throw new InvalidProfile("Perfil-fonte não encontrado.");
}

export async function listSourceProfiles({
  supabase,
  city,
}: {
  supabase: SupabaseClient;
  city: string;
}): Promise<SourceProfile[]> {
  const { data, error } = await supabase
    .from("source_profile")
    .select("id, username, state, collected_at, failure, failed_at, city!inner(slug)")
    .eq("city.slug", city)
    .order("username");
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    username: row.username,
    state: row.state,
    collectedAt: row.collected_at,
    failure: row.failure,
    failedAt: row.failed_at,
  }));
}

/** Failures of the latest collection in the Cities of whoever is asking, for the dashboard. */
export async function failingProfiles({
  supabase,
}: {
  supabase: SupabaseClient;
}): Promise<{ city: string; username: string; failure: string }[]> {
  const { data, error } = await supabase
    .from("source_profile")
    .select("username, failure, city(slug)")
    .eq("state", "authorized")
    .not("failure", "is", null)
    .order("username")
    .overrideTypes<{ username: string; failure: string; city: { slug: string } }[], { merge: false }>();
  if (error) throw error;
  return data.map((row) => ({ city: row.city.slug, username: row.username, failure: row.failure }));
}
