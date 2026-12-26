import type { SupabaseClient } from "@supabase/supabase-js";
import type { VenueAccessibilityFeature } from "./get-agenda";

export type Venue = {
  id: number;
  name: string;
  address: string | null;
  municipality: string;
  latitude: number | null;
  longitude: number | null;
  region: string | null;
  city: string;
  accessibility: VenueAccessibilityFeature[] | null;
};

export type VenueInput = Omit<Venue, "id" | "city">;

export class InvalidVenue extends Error {}

export class VenueNotFound extends Error {
  constructor() {
    super("Local não encontrado.");
  }
}

const columns = "id, name, address, municipality, latitude, longitude, accessibility, region(name), city!inner(slug)";
type VenueRow = Omit<Venue, "city" | "region"> & { city: { slug: string }; region: { name: string } | null };
const toVenue = ({ city, region, ...venue }: VenueRow): Venue => ({
  ...venue,
  city: city.slug,
  region: region?.name ?? null,
});

/** With the Curator's session, only the Venues of their Cities show up. */
export async function listVenues({ supabase, city }: { supabase: SupabaseClient; city: string }): Promise<Venue[]> {
  const { data, error } = await supabase
    .from("venue")
    .select(columns)
    .eq("city.slug", city)
    .order("name")
    .overrideTypes<VenueRow[], { merge: false }>();
  if (error) throw error;
  return data.map(toVenue);
}

export async function getVenue({ supabase, id }: { supabase: SupabaseClient; id: number }): Promise<Venue | null> {
  const { data, error } = await supabase
    .from("venue")
    .select(columns)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<VenueRow, { merge: false }>();
  if (error) throw error;
  return data && toVenue(data);
}

/** Holds for every Event at the Venue. */
export async function updateVenue({
  supabase,
  id,
  input,
}: {
  supabase: SupabaseClient;
  id: number;
  input: VenueInput;
}): Promise<{ city: string }> {
  const { name, address, municipality, latitude, longitude, region, accessibility } = input;
  if (!name.trim()) throw new InvalidVenue("Informe o nome do Local.");
  if (!municipality.trim()) throw new InvalidVenue("Informe o município do Local.");
  if ((latitude === null) !== (longitude === null)) throw new InvalidVenue("Informe a latitude e a longitude juntas.");
  // Written so that NaN fails too.
  if (latitude !== null && longitude !== null && !(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) {
    throw new InvalidVenue("Confira a latitude e a longitude.");
  }

  const { data: current, error: currentError } = await supabase
    .from("venue")
    .select("city_id, latitude, longitude, city!inner(slug)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<
      { city_id: number; latitude: number | null; longitude: number | null; city: { slug: string } },
      { merge: false }
    >();
  if (currentError) throw currentError;
  if (!current) throw new VenueNotFound();
  const moved = latitude !== current.latitude || longitude !== current.longitude;

  const { data, error } = await supabase
    .from("venue")
    .update({
      name: name.trim(),
      address: address?.trim() || null,
      municipality: municipality.trim(),
      latitude,
      longitude,
      region_id: region ? await regionId(supabase, current.city_id, region) : null,
      accessibility: accessibility?.length ? accessibility : null,
      // Google's record would still lead people to the old place.
      ...(moved && { google_place_id: null }),
    })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (data.length === 0) throw new VenueNotFound();
  return { city: current.city.slug };
}

async function regionId(supabase: SupabaseClient, cityId: number, name: string): Promise<number> {
  const { data, error } = await supabase
    .from("region")
    .select("id")
    .eq("city_id", cityId)
    .eq("name", name)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new InvalidVenue("Escolha uma Região da Cidade.");
  return data.id;
}
