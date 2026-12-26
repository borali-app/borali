import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventStatus } from "./get-agenda";
import type { AgeRating, AccessibilityFeature } from "./review";

export type EventDetails = {
  id: number;
  title: string;
  description: string;
  imageUrl: string | null;
  status: EventStatus;
  format: string;
  categories: string[];
  city: { slug: string; name: string; timeZone: string };
  sessions: {
    start: Date;
    end: Date | null;
    venue: { name: string; municipality: string | null; address: string | null };
  }[];
  ageRating: AgeRating | null;
  kidsArea: boolean | null;
  isFree: boolean | null;
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  /** Credited profiles, with the link to the post the Event came from. */
  sources: { profile: string; link: string | null }[];
};

type EventRow = {
  id: number;
  title: string;
  description: string;
  image_url: string | null;
  status: EventStatus;
  city: { slug: string; name: string; time_zone: string };
  format: { name: string };
  category: { name: string }[];
  session: {
    starts_at: string;
    ends_at: string | null;
    venue_text: string | null;
    venue: { name: string; municipality: string; address: string | null } | null;
  }[];
  age_rating: AgeRating | null;
  kids_area: boolean | null;
  is_free: boolean | null;
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  event_source: { collected_post: { profile: string; link: string | null } }[];
};

export async function getEvent({
  supabase,
  city,
  id,
}: {
  supabase: SupabaseClient;
  city: string;
  id: number;
}): Promise<EventDetails | null> {
  const { data, error } = await supabase
    .from("event")
    .select(
      "id, title, description, image_url, status, city!inner(slug, name, time_zone), format(name), category(name), session(starts_at, ends_at, venue_text, venue(name, municipality, address)), age_rating, kids_area, is_free, accessibility, socials, event_source(collected_post(profile, link))",
    )
    .eq("id", id)
    .eq("city.slug", city)
    .order("starts_at", { referencedTable: "session" })
    .order("post_id", { referencedTable: "event_source" })
    .maybeSingle()
    .overrideTypes<EventRow, { merge: false }>();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    title: data.title,
    description: data.description,
    imageUrl: data.image_url,
    status: data.status,
    format: data.format.name,
    categories: data.category.map((category) => category.name).sort((a, b) => a.localeCompare(b, "pt-BR")),
    city: { slug: data.city.slug, name: data.city.name, timeZone: data.city.time_zone },
    sessions: data.session.map((session) => ({
      start: new Date(session.starts_at),
      end: session.ends_at ? new Date(session.ends_at) : null,
      venue: session.venue ?? { name: session.venue_text ?? "", municipality: null, address: null },
    })),
    ageRating: data.age_rating,
    kidsArea: data.kids_area,
    isFree: data.is_free,
    accessibility: data.accessibility,
    socials: data.socials,
    sources: data.event_source.map(({ collected_post }) => collected_post),
  };
}
