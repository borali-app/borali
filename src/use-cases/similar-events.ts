import type { SupabaseClient } from "@supabase/supabase-js";
import { wallTimeInZone, instantInZone } from "@/lib/time-zone";
import type { EventStatus } from "./get-agenda";

export type SimilarEvent = {
  id: number;
  title: string;
  status: EventStatus;
  isPublished: boolean;
  session: { start: Date; venue: string } | null;
};

type Coordinates = { latitude: number | null; longitude: number | null };
type DraftRow = {
  title: string;
  venue_text: string | null;
  sessions: { start: string }[];
  city_id: number;
  city: { time_zone: string };
};
type SessionRow = {
  starts_at: string;
  venue_text: string | null;
  venue: ({ name: string } & Coordinates) | null;
  event: { id: number; title: string; status: EventStatus; unpublished_at: string | null };
};

// Better to suggest too much than to hide a duplicate: the Curator is the one who decides.
const SIMILAR_TITLE = 0.5;
// Stricter, so that "Teatro Riachuelo" does not match "Teatro Alberto Maranhão".
const SIMILAR_VENUE = 0.6;
const NEARBY_VENUE_METERS = 300;
// Each day becomes a filter in the query URL; the first ones of a long season are enough.
const MAX_DAYS = 30;

/** Events in the same City with a Session on the same day, the same or a nearby Venue and a title similar to the Draft's. */
export async function suggestDuplicates({
  supabase,
  draftId,
}: {
  supabase: SupabaseClient;
  draftId: number;
}): Promise<SimilarEvent[]> {
  const { data: draft, error } = await supabase
    .from("draft")
    .select("title, venue_text, sessions, city_id, city(time_zone)")
    .eq("id", draftId)
    .maybeSingle()
    .overrideTypes<DraftRow, { merge: false }>();
  if (error) throw error;
  if (!draft || draft.sessions.length === 0) return [];

  const zone = draft.city.time_zone;
  const days = [...new Set(draft.sessions.map((session) => session.start.slice(0, 10)))].sort().slice(0, MAX_DAYS);
  const { data: sessions, error: sessionsError } = await supabase
    .from("session")
    .select("starts_at, venue_text, venue(name, latitude, longitude), event!inner(id, title, status, unpublished_at)")
    .eq("event.city_id", draft.city_id)
    .or(days.map((day) => onDay(day, zone)).join(","))
    .order("starts_at")
    .overrideTypes<SessionRow[], { merge: false }>();
  if (sessionsError) throw sessionsError;

  const withSimilarTitle = sessions
    .map((session) => ({ session, similarity: similarity(draft.title, session.event.title) }))
    .filter((candidate) => candidate.similarity >= SIMILAR_TITLE);
  if (withSimilarTitle.length === 0) return [];

  const isSamePlace = await venueMatcher(supabase, draft.city_id, draft.venue_text);
  const similar = new Map<number, SimilarEvent>();
  for (const { session } of withSimilarTitle.sort((a, b) => b.similarity - a.similarity)) {
    if (similar.has(session.event.id) || !isSamePlace(session)) continue;
    const { unpublished_at, ...event } = session.event;
    similar.set(event.id, { ...event, isPublished: unpublished_at === null, session: summarize(session) });
  }
  return [...similar.values()];
}

/** Search by title, for the Update of an Event that moved to another day and so is not suggested. */
export async function searchEventsByTitle({
  supabase,
  city,
  text,
}: {
  supabase: SupabaseClient;
  city: string;
  text: string;
}): Promise<SimilarEvent[]> {
  if (!text.trim()) return [];
  const { data, error } = await supabase
    .from("event")
    .select("id, title, status, unpublished_at, city!inner(slug), session(starts_at, venue_text, venue(name, latitude, longitude))")
    .eq("city.slug", city)
    .ilike("title", containing(text))
    .order("id", { ascending: false })
    .order("starts_at", { referencedTable: "session" })
    .limit(10)
    .overrideTypes<(SessionRow["event"] & { session: Omit<SessionRow, "event">[] })[], { merge: false }>();
  if (error) throw error;
  return data.map(({ id, title, status, unpublished_at, session }) => ({
    id,
    title,
    status,
    isPublished: unpublished_at === null,
    session: session[0] ? summarize(session[0]) : null,
  }));
}

/** LIKE pattern for the text anywhere, taken literally. */
export const containing = (text: string) => `%${text.trim().replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

function summarize(session: Omit<SessionRow, "event">) {
  return { start: new Date(session.starts_at), venue: venueName(session) };
}

function venueName(session: Omit<SessionRow, "event">): string {
  return session.venue?.name ?? session.venue_text ?? "";
}

function onDay(day: string, zone: string): string {
  const nextDay = new Date(Date.parse(`${day}T00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const start = instantInZone(`${day}T00:00`, zone).toISOString();
  const end = instantInZone(`${nextDay}T00:00`, zone).toISOString();
  return `and(starts_at.gte.${start},starts_at.lt.${end})`;
}

/**
 * The Draft only has its venue as text. To measure distance, the text is matched to registered Venues with a
 * similar name. Without a venue in the Draft there is nothing to compare, and the Venue rules nothing out.
 */
async function venueMatcher(supabase: SupabaseClient, cityId: number, text: string | null) {
  if (!text?.trim()) return () => true;
  const { data, error } = await supabase
    .from("venue")
    .select("name, latitude, longitude")
    .eq("city_id", cityId)
    .not("latitude", "is", null)
    .order("id");
  if (error) throw error;
  const knownVenues = data.filter((venue) => similarity(text, venue.name) >= SIMILAR_VENUE);
  return (session: SessionRow) =>
    similarity(text, venueName(session)) >= SIMILAR_VENUE ||
    knownVenues.some((venue) => session.venue && metersBetween(venue, session.venue) <= NEARBY_VENUE_METERS);
}

const STOPWORDS = new Set(["a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "na", "no", "nas", "nos", "em", "com", "para"]);

function words(text: string): Set<string> {
  const unaccented = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return new Set((unaccented.match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !STOPWORDS.has(word)));
}

/** Share of the shorter text's words found in the other one: "Forró" and "Forró na Ribeira" give 1. */
function similarity(a: string, b: string): number {
  const [shorter, longer] = [words(a), words(b)].sort((x, y) => x.size - y.size);
  if (shorter.size === 0) return 0;
  return [...shorter].filter((word) => longer.has(word)).length / shorter.size;
}

function metersBetween(a: Coordinates, b: Coordinates): number {
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) return Infinity;
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * Starting point for the Sessions of an Update: the Draft's replace those on the same day, and those on other
 * days stay, so that a post about a single date does not erase the rest of the Event.
 */
export function mergeSessions(
  currentSessions: { start: Date; end: Date | null }[],
  draftSessions: { start: string; end: string | null }[],
  zone: string,
): { start: string; end: string | null }[] {
  const draftDays = new Set(draftSessions.map((session) => session.start.slice(0, 10)));
  return currentSessions
    .map(({ start, end }) => ({ start: wallTimeInZone(start, zone), end: end && wallTimeInZone(end, zone) }))
    .filter((session) => !draftDays.has(session.start.slice(0, 10)))
    .concat(draftSessions)
    .sort((a, b) => a.start.localeCompare(b.start));
}
