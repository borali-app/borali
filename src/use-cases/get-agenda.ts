import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { instantInZone, wallTimeInZone } from "@/lib/time-zone";
import { ageRatings, venueAccessibilityFeatures } from "./extract-drafts";
import type { AccessibilityFeature, AgeRating } from "./review";

export type EventStatus = "confirmed" | "postponed" | "cancelled";

export type VenueAccessibilityFeature = (typeof venueAccessibilityFeatures)[number];

/** Filters combine with each other; "not informed" never matches a filter. */
export type AgendaFilters = {
  /** "today", "weekend" or a day ("2026-12-20"), in the City's time zone. */
  when?: string;
  /** Any of these Categories. */
  categories?: string[];
  isFree?: boolean;
  /** Any of these Regions. */
  regions?: string[];
  /** Suitable for this age: "12" also brings L and 10. */
  ageRating?: AgeRating;
  kidsArea?: boolean;
  /** All of these features, from the Event or from the Venue. */
  accessibility?: (AccessibilityFeature | VenueAccessibilityFeature)[];
};

export type AgendaSession = {
  isToday: boolean;
  start: Date;
  end: Date | null;
  venue: { name: string; municipality: string | null };
  event: {
    id: number;
    title: string;
    status: EventStatus;
    format: string;
    categories: string[];
    isFree: boolean | null;
    priceMin: number | null;
    priceMax: number | null;
  };
};

export type Agenda = {
  city: { slug: string; name: string; timeZone: string };
  sessions: AgendaSession[];
};

type SessionRow = {
  starts_at: string;
  ends_at: string | null;
  venue_text: string | null;
  venue: { name: string; municipality: string } | null;
  event: {
    id: number;
    title: string;
    status: EventStatus;
    is_free: boolean | null;
    price_min: number | null;
    price_max: number | null;
    format: { name: string };
    category: { name: string }[];
  };
};

export async function getAgenda({
  supabase,
  clock,
  city: slug,
  filters = {},
}: {
  supabase: SupabaseClient;
  clock: Clock;
  city: string;
  filters?: AgendaFilters;
}): Promise<Agenda | null> {
  const { data: city, error: cityError } = await supabase
    .from("city")
    .select("id, slug, name, time_zone")
    .eq("slug", slug)
    .maybeSingle();
  if (cityError) throw cityError;
  if (!city) return null;

  const now = clock.now();
  const eventFeatures = filters.accessibility?.filter((feature) => !isVenueFeature(feature)) ?? [];
  const venueFeatures = filters.accessibility?.filter(isVenueFeature) ?? [];
  const byRegion = !!filters.regions?.length;
  const byCategory = !!filters.categories?.length;
  const venue = `venue${byRegion || venueFeatures.length > 0 ? "!inner" : ""}(name, municipality${byRegion ? ", region!inner(name)" : ""})`;
  // "wanted" only filters: the Event still comes with all its Categories.
  const wanted = byCategory ? ", wanted:event_category!inner(category!inner(name))" : "";

  let query = supabase
    .from("session")
    .select(
      `starts_at, ends_at, venue_text, ${venue}, event!inner(id, title, status, is_free, price_min, price_max, format(name), category(name)${wanted})`,
    )
    .eq("event.city_id", city.id)
    .is("event.unpublished_at", null)
    .or(sessionNotOverAt(now));
  if (filters.when) {
    const { from, to, ongoingAt } = period(filters.when, now, city.time_zone);
    query = query
      .lt("starts_at", to.toISOString())
      .or(`starts_at.gte.${from.toISOString()},ends_at.gt.${ongoingAt.toISOString()}`);
  }
  if (byCategory) query = query.in("event.wanted.category.name", filters.categories!);
  if (byRegion) query = query.in("venue.region.name", filters.regions!);
  if (filters.isFree !== undefined) query = query.eq("event.is_free", filters.isFree);
  if (filters.kidsArea !== undefined) query = query.eq("event.kids_area", filters.kidsArea);
  if (filters.ageRating) {
    query = query.in("event.age_rating", ageRatings.slice(0, ageRatings.indexOf(filters.ageRating) + 1));
  }
  if (eventFeatures.length > 0) query = query.contains("event.accessibility", eventFeatures);
  if (venueFeatures.length > 0) query = query.contains("venue.accessibility", venueFeatures);

  const { data, error } = await query
    .order("starts_at")
    .order("id")
    .overrideTypes<SessionRow[], { merge: false }>();
  if (error) throw error;

  const today = period("today", now, city.time_zone);
  return {
    city: { slug: city.slug, name: city.name, timeZone: city.time_zone },
    sessions: data.map((row) => ({
      isToday: isWithin(row, today),
      start: new Date(row.starts_at),
      end: row.ends_at ? new Date(row.ends_at) : null,
      venue: row.venue ?? { name: row.venue_text ?? "", municipality: null },
      event: {
        id: row.event.id,
        title: row.event.title,
        status: row.event.status,
        isFree: row.event.is_free,
        priceMin: row.event.price_min,
        priceMax: row.event.price_max,
        format: row.event.format.name,
        categories: row.event.category.map((category) => category.name).sort((a, b) => a.localeCompare(b, "pt-BR")),
      },
    })),
  };
}

// Without an end time, the Session is over once it starts.
function sessionNotOverAt(instant: Date): string {
  const iso = instant.toISOString();
  return `ends_at.gte.${iso},and(ends_at.is.null,starts_at.gte.${iso})`;
}

const isVenueFeature = (feature: string): feature is VenueAccessibilityFeature =>
  (venueAccessibilityFeatures as readonly string[]).includes(feature);

type Period = {
  from: Date;
  to: Date;
  /** A Session that started before the period belongs to it if still going on at this point. */
  ongoingAt: Date;
};

function period(when: string, now: Date, timeZone: string): Period {
  const today = wallTimeInZone(now, timeZone).slice(0, 10);
  const at = (day: string, time: string) => instantInZone(`${day}T${time}`, timeZone);
  if (when === "weekend") {
    // From Friday to Sunday; on those days, the current one.
    const weekday = new Date(`${today}T00:00Z`).getUTCDay();
    const friday = addDays(today, weekday === 0 ? -2 : 5 - weekday);
    return { from: at(friday, "00:00"), to: at(addDays(friday, 3), "00:00"), ongoingAt: at(friday, "06:00") };
  }
  const day = when === "today" ? today : when;
  // A show that ends at 2 am belongs to the day before; an exhibition still open in the morning belongs to both.
  return { from: at(day, "00:00"), to: at(addDays(day, 1), "00:00"), ongoingAt: at(day, "06:00") };
}

function isWithin(row: Pick<SessionRow, "starts_at" | "ends_at">, { from, to, ongoingAt }: Period): boolean {
  const start = new Date(row.starts_at);
  return start < to && (start >= from || (row.ends_at !== null && new Date(row.ends_at) > ongoingAt));
}

function addDays(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T00:00Z`) + amount * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Categories and Regions the public can choose from in the City's agenda. */
export async function listFilterOptions({
  supabase,
  city,
}: {
  supabase: SupabaseClient;
  city: string;
}): Promise<{ categories: string[]; regions: string[] }> {
  const [categories, regions] = await Promise.all([
    supabase.from("category").select("name"),
    supabase.from("region").select("name, city!inner(slug)").eq("city.slug", city).order("id"),
  ]);
  if (categories.error) throw categories.error;
  if (regions.error) throw regions.error;
  return {
    categories: categories.data.map((category) => category.name).sort((a, b) => a.localeCompare(b, "pt-BR")),
    regions: regions.data.map((region) => region.name),
  };
}
