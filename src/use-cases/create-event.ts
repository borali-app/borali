import type { SupabaseClient } from "@supabase/supabase-js";
import { instantInZone } from "@/lib/time-zone";
import type { FoundVenue } from "./search-venues";
import type { AgeRating, AccessibilityFeature } from "./review";

export type EventVenue =
  | { type: "text"; text: string }
  | { type: "saved"; id: number }
  | { type: "found"; venue: FoundVenue; region: string | null };

export type EventInput = {
  city: string;
  title: string;
  description?: string;
  imageUrl?: string | null;
  format: string;
  categories: string[];
  venue: EventVenue;
  sessions: { start: string; end?: string }[];
  /** null = "not informed". */
  ageRating?: AgeRating | null;
  kidsArea?: boolean | null;
  /** About the ticket only, regardless of a cover charge. */
  isFree?: boolean | null;
  accessibility?: AccessibilityFeature[] | null;
  socials?: string[] | null;
};

export const RLS_DENIED = "42501";

export class PermissionDenied extends Error {
  constructor() {
    super("Você não tem permissão para curar esta Cidade.");
  }
}

export async function createEvent({
  supabase,
  input,
}: {
  supabase: SupabaseClient;
  input: EventInput;
}): Promise<{ id: number }> {
  const { data: id, error } = await supabase.rpc("create_event", { input: await buildEventPayload(supabase, input) });
  if (error) throw error.code === RLS_DENIED ? new PermissionDenied() : error;
  return { id };
}

/** Resolves Format, Categories and Venue and converts the Sessions from the City's time zone. Returns only the given fields. */
export async function buildEventPayload(
  supabase: SupabaseClient,
  input: Pick<EventInput, "city"> & Partial<EventInput>,
): Promise<Record<string, unknown>> {
  const city = await fetchOne(
    supabase.from("city").select("id, time_zone").eq("slug", input.city).maybeSingle(),
  );
  const payload: Record<string, unknown> = {
    city_id: city.id,
    title: input.title,
    description: input.description,
    image_url: input.imageUrl,
    age_rating: input.ageRating,
    kids_area: input.kidsArea,
    is_free: input.isFree,
    accessibility: input.accessibility,
    socials: input.socials,
  };
  if (input.format !== undefined) {
    const format = await fetchOne(supabase.from("format").select("id").eq("name", input.format).maybeSingle());
    payload.format_id = format.id;
  }
  if (input.categories) {
    const { data: categories, error } = await supabase.from("category").select("id").in("name", input.categories);
    if (error) throw error;
    payload.categories = categories.map((category) => category.id);
  }
  if (input.venue) {
    payload.venue_id = input.venue.type === "text" ? null : await venueId(supabase, city.id, input.venue);
    payload.venue_text = input.venue.type === "text" ? input.venue.text : null;
  }
  if (input.sessions) {
    const toIso = (wallTime: string) => instantInZone(wallTime, city.time_zone).toISOString();
    payload.sessions = input.sessions.map((session) => ({
      start: toIso(session.start),
      end: session.end ? toIso(session.end) : null,
    }));
  }
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
}

async function venueId(
  supabase: SupabaseClient,
  cityId: number,
  venue: Exclude<EventVenue, { type: "text" }>,
): Promise<number> {
  if (venue.type === "saved") return venue.id;

  const { data: existing, error } = await supabase
    .from("venue")
    .select("id")
    .eq("city_id", cityId)
    .eq("google_place_id", venue.venue.googlePlaceId)
    .maybeSingle();
  if (error) throw error;
  if (existing) return existing.id;

  const region = venue.region
    ? await fetchOne(
        supabase.from("region").select("id").eq("city_id", cityId).eq("name", venue.region).maybeSingle(),
      )
    : null;
  const { data: created, error: createError } = await supabase
    .from("venue")
    .insert({
      city_id: cityId,
      region_id: region?.id ?? null,
      google_place_id: venue.venue.googlePlaceId,
      name: venue.venue.name,
      address: venue.venue.address,
      municipality: venue.venue.municipality,
      latitude: venue.venue.latitude,
      longitude: venue.venue.longitude,
    })
    .select("id")
    .single();
  if (createError) throw createError.code === RLS_DENIED ? new PermissionDenied() : createError;
  return created.id;
}

async function fetchOne<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw error;
  if (!data) throw new Error("not found");
  return data;
}
