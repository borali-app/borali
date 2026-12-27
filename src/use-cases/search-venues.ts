import type { SupabaseClient } from "@supabase/supabase-js";

export type FoundVenue = {
  googlePlaceId: string;
  name: string;
  address: string;
  municipality: string;
  latitude: number;
  longitude: number;
};

export interface VenueSearch {
  search(text: string, city: { name: string }): Promise<FoundVenue[]>;
}

export type SavedVenue = {
  id: number;
  name: string;
  address: string | null;
  municipality: string;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
};

type VenueRow = {
  id: number;
  name: string;
  address: string | null;
  municipality: string;
  latitude: number | null;
  longitude: number | null;
  google_place_id: string | null;
  region: { name: string } | null;
};

const columns = "id, name, address, municipality, latitude, longitude, google_place_id, region(name), city!inner(slug)";

export type VenueResults = {
  saved: SavedVenue[];
  found: FoundVenue[];
  /** The map search failed: an empty `found` does not mean that the place does not exist. */
  mapFailed: boolean;
  /** Why the search did not run at all. */
  refused?: string;
};

/** Without the map, the City's saved Venues still show up. */
export async function searchVenues({
  supabase,
  search,
  city: slug,
  text,
}: {
  supabase: SupabaseClient;
  search: VenueSearch;
  city: string;
  text: string;
}): Promise<VenueResults> {
  const { data: city, error } = await supabase.from("city").select("name").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!city) return { saved: [], found: [], mapFailed: false };

  const term = text.trim().replace(/[\\%_]/g, (character) => `\\${character}`);
  let mapFailed = false;
  const [byName, found] = await Promise.all([
    supabase.from("venue").select(columns).eq("city.slug", slug).ilike("name", `%${term}%`).limit(10),
    search.search(text, city).catch((error): FoundVenue[] => {
      console.error("The map search failed", error);
      mapFailed = true;
      return [];
    }),
  ]);
  if (byName.error) throw byName.error;
  const byPlace = await supabase
    .from("venue")
    .select(columns)
    .eq("city.slug", slug)
    .in("google_place_id", found.map((venue) => venue.googlePlaceId));
  if (byPlace.error) throw byPlace.error;

  const rows = new Map<number, VenueRow>();
  for (const row of [...byName.data, ...byPlace.data] as unknown as VenueRow[]) rows.set(row.id, row);
  const savedPlaces = new Set([...rows.values()].map((row) => row.google_place_id));

  return {
    saved: [...rows.values()]
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((row) => ({
        id: row.id,
        name: row.name,
        address: row.address,
        municipality: row.municipality,
        region: row.region?.name ?? null,
        latitude: row.latitude,
        longitude: row.longitude,
      })),
    found: found.filter((venue) => !savedPlaces.has(venue.googlePlaceId)),
    mapFailed,
  };
}
