import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { SAVED_EVENTS_LIMIT } from "@/lib/device-data";
import type { EventStatus } from "./get-agenda";
import { nextOrLast } from "./past-events";

export type SavedEventDetails = {
  id: number;
  title: string;
  status: EventStatus;
  city: { slug: string; timeZone: string };
  /** The next Session or, when there is none, the last one. */
  session: Date | null;
  hasNext: boolean;
};

type Row = {
  id: number;
  title: string;
  status: EventStatus;
  city: { slug: string; time_zone: string };
  session: { starts_at: string; ends_at: string | null }[];
};

/** Events the device has saved: those still to come first, by date. Leaves out those no longer on the site. */
export async function getSavedEvents({
  supabase,
  clock,
  ids,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  /** Straight from the visitor. */
  ids: unknown;
}): Promise<SavedEventDetails[]> {
  const valid = Array.isArray(ids) ? ids.filter((id) => Number.isSafeInteger(id) && id > 0) : [];
  if (valid.length === 0) return [];
  const { data, error } = await supabase
    .from("event")
    .select("id, title, status, city(slug, time_zone), session(starts_at, ends_at)")
    .in("id", valid.slice(0, SAVED_EVENTS_LIMIT))
    .is("unpublished_at", null)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw error;

  const now = clock.now();
  const time = ({ session }: SavedEventDetails) => session?.getTime() ?? 0;
  return data
    .map((event) => ({
      id: event.id,
      title: event.title,
      status: event.status,
      city: { slug: event.city.slug, timeZone: event.city.time_zone },
      session: nextOrLast(event.session, now),
      hasNext: event.session.some(({ starts_at, ends_at }) => new Date(ends_at ?? starts_at) >= now),
    }))
    .sort((a, b) => Number(b.hasNext) - Number(a.hasNext) || (a.hasNext ? time(a) - time(b) : time(b) - time(a)));
}

/** The City and the Categories the public can follow in it. */
export async function getFollowOptions({
  supabase,
  city: slug,
}: {
  supabase: SupabaseClient;
  city: string;
}): Promise<{ city: { slug: string; name: string }; categories: { id: number; name: string }[] } | null> {
  const [city, categories] = await Promise.all([
    supabase.from("city").select("slug, name").eq("slug", slug).maybeSingle(),
    supabase.from("category").select("id, name"),
  ]);
  if (city.error) throw city.error;
  if (categories.error) throw categories.error;
  if (!city.data) return null;
  return { city: city.data, categories: categories.data.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
}
