import type { SupabaseClient } from "@supabase/supabase-js";
import type { LineupItem } from "@/lib/lineup";
import type { EventStatus, VenueAccessibilityFeature } from "./get-agenda";
import { toRecurrence, type Recurrence, type RecurrenceRow } from "./recurrence";
import type { AgeRating, AccessibilityFeature, ParkingOption } from "./review";

/** Without an id, it is a free-text place that has not become a Venue. */
export type SessionVenue = {
  id: number | null;
  name: string;
  municipality: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  googlePlaceId: string | null;
  accessibility: VenueAccessibilityFeature[] | null;
};

export type EventSession = {
  start: Date;
  end: Date | null;
  /** Only the days are known: start and end are at 0:00 of the first and the last. */
  allDay: boolean;
  overAt: Date;
  venue: SessionVenue;
};

export type EventDetails = {
  id: number;
  isPublished: boolean;
  title: string;
  description: string;
  imageUrl: string | null;
  status: EventStatus;
  format: string;
  categories: string[];
  city: { slug: string; name: string; timeZone: string };
  sessions: EventSession[];
  recurrence: Recurrence | null;
  producers: { id: number; name: string; company: string | null }[];
  ageRating: AgeRating | null;
  kidsArea: boolean | null;
  isFree: boolean | null;
  priceMin: number | null;
  priceMax: number | null;
  coverCharge: number | null;
  ticketUrl: string | null;
  lineup: LineupItem[] | null;
  parking: ParkingOption[] | null;
  contact: string | null;
  layoutImageUrl: string | null;
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  /** Credited profiles, with the link to the post the Event came from. */
  sources: { profile: string; link: string | null }[];
  /** Credited Producers, who sent the Event themselves. */
  submittedBy: { id: number; name: string }[];
};

type EventRow = {
  id: number;
  unpublished_at: string | null;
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
    all_day: boolean;
    over_at: string;
    venue_text: string | null;
    venue: (Omit<SessionVenue, "id" | "googlePlaceId"> & { id: number; google_place_id: string | null }) | null;
  }[];
  recurrence: RecurrenceRow | null;
  event_producer: { producer: EventDetails["producers"][number] }[];
  age_rating: AgeRating | null;
  kids_area: boolean | null;
  is_free: boolean | null;
  price_min: number | null;
  price_max: number | null;
  cover_charge: number | null;
  ticket_url: string | null;
  lineup: LineupItem[] | null;
  parking: ParkingOption[] | null;
  contact: string | null;
  layout_image_url: string | null;
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  event_source: { collected_post: { profile: string; link: string | null } }[];
  submission: { producer: { id: number; name: string }; target_event_id: number | null }[];
};

/** For the public: an Event taken down is as good as missing. */
export async function getEvent({
  supabase,
  city,
  id,
}: {
  supabase: SupabaseClient;
  city: string;
  id: number;
}): Promise<EventDetails | null> {
  const event = await fetchEvent(supabase, id);
  return event?.isPublished && event.city.slug === city ? event : null;
}

/** For the Curator, whose session (RLS) limits it to their Cities: includes Events taken down. */
export async function getCuratedEvent({
  supabase,
  id,
}: {
  supabase: SupabaseClient;
  id: number;
}): Promise<EventDetails | null> {
  return fetchEvent(supabase, id);
}

async function fetchEvent(supabase: SupabaseClient, id: number): Promise<EventDetails | null> {
  const { data, error } = await supabase
    .from("event")
    .select(
      "id, unpublished_at, title, description, image_url, status, city!inner(slug, name, time_zone), format(name), category(name), session(starts_at, ends_at, all_day, over_at, venue_text, venue(id, name, municipality, address, latitude, longitude, google_place_id, accessibility)), recurrence(frequency, start_day, start_time, end_time, until, paused), event_producer(producer(id, name, company)), age_rating, kids_area, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact, layout_image_url, accessibility, socials, event_source(collected_post(profile, link)), submission(target_event_id, producer(id, name))",
    )
    .eq("id", id)
    .order("starts_at", { referencedTable: "session" })
    .order("position", { referencedTable: "event_producer" })
    .order("post_id", { referencedTable: "event_source" })
    .maybeSingle()
    .overrideTypes<EventRow, { merge: false }>();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    isPublished: data.unpublished_at === null,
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
      allDay: session.all_day,
      overAt: new Date(session.over_at),
      venue: sessionVenue(session),
    })),
    recurrence: data.recurrence && toRecurrence(data.recurrence),
    producers: data.event_producer.map(({ producer }) => producer),
    ageRating: data.age_rating,
    kidsArea: data.kids_area,
    isFree: data.is_free,
    priceMin: data.price_min,
    priceMax: data.price_max,
    coverCharge: data.cover_charge,
    ticketUrl: data.ticket_url,
    lineup: data.lineup,
    parking: data.parking,
    contact: data.contact,
    layoutImageUrl: data.layout_image_url,
    accessibility: data.accessibility,
    socials: data.socials,
    sources: data.event_source.map(({ collected_post }) => collected_post),
    submittedBy: [...new Map(
        // Asking for a change does not make them the source of the Event.
        data.submission.filter((sent) => sent.target_event_id === null).map(({ producer }) => [producer.id, producer]),
      ).values()],
  };
}

function sessionVenue({ venue, venue_text }: EventRow["session"][number]): SessionVenue {
  if (!venue) {
    return {
      id: null,
      name: venue_text ?? "",
      municipality: null,
      address: null,
      latitude: null,
      longitude: null,
      googlePlaceId: null,
      accessibility: null,
    };
  }
  const { google_place_id: googlePlaceId, ...fields } = venue;
  return { ...fields, googlePlaceId };
}

/** The Sessions still to come or going on. None: it is a Past Event. */
export function upcomingSessions(event: Pick<EventDetails, "sessions">, now: Date): EventSession[] {
  return event.sessions.filter((session) => session.overAt >= now);
}
