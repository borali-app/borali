import type { SupabaseClient } from "@supabase/supabase-js";
import { PermissionDenied } from "./create-event";

export type Role = "admin" | "curator";
export type CuratedCity = { slug: string; name: string; timeZone: string };
export type Member = { email: string; role: Role; cities: CuratedCity[] };
export type Invite = { email: string; role: Role; cities: string[] };

const RLS_DENIED = "42501";

export async function inviteMember({
  supabase,
  invite,
}: {
  supabase: SupabaseClient;
  invite: Invite;
}): Promise<void> {
  const { error } = await supabase.rpc("invite_member", {
    invited_email: invite.email,
    invited_role: invite.role,
    slugs: invite.cities,
  });
  if (error) throw error.code === RLS_DENIED ? new PermissionDenied() : error;
}

export async function getMember({ supabase }: { supabase: SupabaseClient }): Promise<Member | null> {
  const { data: claims } = await supabase.auth.getClaims();
  const email = claims?.claims.email?.toLowerCase();
  if (!email) return null;

  const { data: member, error } = await supabase.from("member").select("role").eq("email", email).maybeSingle();
  if (error) throw error;
  if (!member) return null;

  const query =
    member.role === "admin"
      ? supabase.from("city").select("slug, name, time_zone")
      : supabase
          .from("city")
          .select("slug, name, time_zone, member_city!inner(email)")
          .eq("member_city.email", email);
  const { data: cities, error: citiesError } = await query.order("name").order("slug");
  if (citiesError) throw citiesError;

  return {
    email,
    role: member.role,
    cities: cities.map((city) => ({ slug: city.slug, name: city.name, timeZone: city.time_zone })),
  };
}

export type InvitedMember = { email: string; role: Role; cities: { slug: string; name: string }[] };

export async function listMembers({ supabase }: { supabase: SupabaseClient }): Promise<InvitedMember[]> {
  const { data, error } = await supabase
    .from("member")
    .select("email, role, member_city(city(slug, name))")
    .order("email");
  if (error) throw error;
  return (data as unknown as MemberRow[]).map((member) => ({
    email: member.email,
    role: member.role,
    cities: member.member_city
      .map(({ city }) => city)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  }));
}

type MemberRow = {
  email: string;
  role: Role;
  member_city: { city: { slug: string; name: string } }[];
};

export class OwnAccess extends Error {
  constructor() {
    super("Ninguém remove o próprio acesso. Peça a outro Admin.");
  }
}

/** Takes effect at once: every permission comes from the invite, even with a session open. */
export async function removeMember({ supabase, email }: { supabase: SupabaseClient; email: string }): Promise<void> {
  const { data, error } = await supabase.from("member").delete().eq("email", email).select("email");
  if (error) throw error.code === RLS_DENIED ? new PermissionDenied() : error;
  if (data.length > 0) return;
  const member = await getMember({ supabase });
  if (member?.role !== "admin") throw new PermissionDenied();
  // For an Admin only their own is refused; anyone else's was already gone.
  if (member.email === email) throw new OwnAccess();
}
