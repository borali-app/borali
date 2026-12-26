import type { SupabaseClient } from "@supabase/supabase-js";
import type { VenueAccessibilityFeature } from "./get-agenda";

export type Venue = {
  id: number;
  name: string;
  address: string | null;
  municipality: string;
  city: string;
  accessibility: VenueAccessibilityFeature[] | null;
};

export class VenueNotFound extends Error {
  constructor() {
    super("Local não encontrado.");
  }
}

const columns = "id, name, address, municipality, accessibility, city!inner(slug)";
type VenueRow = Omit<Venue, "city"> & { city: { slug: string } };
const toVenue = ({ city, ...venue }: VenueRow): Venue => ({ ...venue, city: city.slug });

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

/** Holds for every Event at the Venue. null = "not informed". */
export async function updateVenueAccessibility({
  supabase,
  id,
  accessibility,
}: {
  supabase: SupabaseClient;
  id: number;
  accessibility: VenueAccessibilityFeature[] | null;
}): Promise<void> {
  const { data, error } = await supabase.from("venue").update({ accessibility }).eq("id", id).select("id");
  if (error) throw error;
  if (data.length === 0) throw new VenueNotFound();
}
