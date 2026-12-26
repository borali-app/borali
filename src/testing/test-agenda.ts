import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

type TestCity = { id: number; slug: string };

export async function createCity(supabase: SupabaseClient): Promise<TestCity> {
  const slug = `city-${randomUUID()}`;
  const { data, error } = await supabase
    .from("city")
    .insert({ slug, name: "Cidade de teste", time_zone: "America/Fortaleza" })
    .select("id, slug")
    .single();
  if (error) throw error;
  return data;
}

type TestSession = {
  start: string;
  end?: string;
  venue?: { name: string; municipality: string; address?: string; latitude?: number; longitude?: number; region?: string; accessibility?: string[] } | string;
};

export async function createEvent(
  supabase: SupabaseClient,
  {
    city,
    title,
    description = "",
    imageUrl = null,
    format = "Show",
    categories = ["Música"],
    status = "confirmed",
    ageRating = null,
    kidsArea = null,
    isFree = null,
    accessibility = null,
    sessions,
  }: {
    city: TestCity;
    title: string;
    description?: string;
    imageUrl?: string | null;
    format?: string;
    categories?: string[];
    status?: "confirmed" | "postponed" | "cancelled";
    ageRating?: string | null;
    kidsArea?: boolean | null;
    isFree?: boolean | null;
    accessibility?: string[] | null;
    sessions: TestSession[];
  },
): Promise<{ id: number }> {
  const { data: savedFormat, error: formatError } = await supabase
    .from("format")
    .select("id")
    .eq("name", format)
    .single();
  if (formatError) throw formatError;

  const { data: event, error: eventError } = await supabase
    .from("event")
    .insert({
      city_id: city.id,
      format_id: savedFormat.id,
      title,
      description,
      image_url: imageUrl,
      status,
      age_rating: ageRating,
      kids_area: kidsArea,
      is_free: isFree,
      accessibility,
    })
    .select("id")
    .single();
  if (eventError) throw eventError;

  const { data: savedCategories, error: categoriesError } = await supabase
    .from("category")
    .select("id")
    .in("name", categories);
  if (categoriesError) throw categoriesError;
  const { error: eventCategoryError } = await supabase
    .from("event_category")
    .insert(savedCategories.map((category) => ({ event_id: event.id, category_id: category.id })));
  if (eventCategoryError) throw eventCategoryError;

  for (const session of sessions) {
    let venueId: number | null = null;
    if (typeof session.venue === "object") {
      const regionId = session.venue.region ? await ensureRegion(supabase, city.id, session.venue.region) : null;
      const { data: venue, error } = await supabase
        .from("venue")
        .insert({
          city_id: city.id,
          name: session.venue.name,
          municipality: session.venue.municipality,
          address: session.venue.address ?? null,
          latitude: session.venue.latitude ?? null,
          longitude: session.venue.longitude ?? null,
          region_id: regionId,
          accessibility: session.venue.accessibility ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      venueId = venue.id;
    }
    const { error } = await supabase.from("session").insert({
      event_id: event.id,
      starts_at: session.start,
      ends_at: session.end ?? null,
      venue_id: venueId,
      venue_text: typeof session.venue === "string" ? session.venue : venueId ? null : "Local a definir",
    });
    if (error) throw error;
  }

  return event;
}

async function ensureRegion(supabase: SupabaseClient, cityId: number, name: string): Promise<number> {
  const { data, error } = await supabase
    .from("region")
    .upsert({ city_id: cityId, name }, { onConflict: "city_id,name" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}
