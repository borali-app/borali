import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { buildEventPayload, PermissionDenied, RLS_DENIED, withImages, type EventInput } from "./create-event";
import { EventNotFound } from "./event-not-found";
import type { EventStatus } from "./get-agenda";
import type { ImageStore } from "./images";
import { notOverAt } from "./past-events";
import { containing } from "./similar-events";

export type CuratedEvent = {
  id: number;
  title: string;
  status: EventStatus;
  isPublished: boolean;
  /** The next Session or, in a Past Event, the last one. null when a paused or ended Recurrence left none. */
  session: Date | null;
  isPaused: boolean;
};

type Row = {
  id: number;
  title: string;
  status: EventStatus;
  unpublished_at: string | null;
  session: { starts_at: string; ends_at: string | null }[];
  recurrence: { paused: boolean } | null;
};

const PAGE_SIZE = 50;
const NOT_FOUND = "P0002";

/** The City's Events in the panel, newest records first, including those taken down. A search looks at all of them. */
export async function listCuratedEvents({
  supabase,
  clock,
  city,
  filter,
  page = 1,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  city: string;
  filter: "current" | "past" | { title: string };
  page?: number;
}): Promise<{ events: CuratedEvent[]; hasMore: boolean }> {
  const now = clock.now();
  const from = (page - 1) * PAGE_SIZE;
  let query = supabase
    .from("event")
    .select(
      `id, title, status, unpublished_at, city!inner(slug), recurrence(paused), session${filter === "current" ? "!inner" : ""}(starts_at, ends_at)${filter === "past" ? ", current:session()" : ""}`,
    )
    .eq("city.slug", city);
  if (filter === "past") query = query.or(notOverAt(now), { referencedTable: "current" }).is("current", null);
  else if (filter === "current") query = query.or(notOverAt(now), { referencedTable: "session" });
  else query = query.ilike("title", containing(filter.title));

  const { data, error } = await query
    .order("id", { ascending: false })
    // One more than the page, to know whether there is a next one.
    .range(from, from + PAGE_SIZE)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw error;
  return {
    events: data.slice(0, PAGE_SIZE).map(({ id, title, status, unpublished_at, session, recurrence }) => ({
      id,
      title,
      status,
      isPublished: unpublished_at === null,
      session: nextOrLast(session, now),
      isPaused: recurrence?.paused ?? false,
    })),
    hasMore: data.length > PAGE_SIZE,
  };
}

function nextOrLast(sessions: Row["session"], now: Date): Date | null {
  if (sessions.length === 0) return null;
  const starts = (list: Row["session"]) => list.map(({ starts_at }) => Date.parse(starts_at));
  const upcoming = sessions.filter(({ starts_at, ends_at }) => new Date(ends_at ?? starts_at) >= now);
  return new Date(upcoming.length > 0 ? Math.min(...starts(upcoming)) : Math.max(...starts(sessions)));
}

export type EventEdit = Partial<Omit<EventInput, "city" | "imageUrl">> & {
  status?: EventStatus;
  /** The flyer. null takes the current one away. */
  image?: Blob | null;
};

/**
 * Changes only the given fields of a published Event. The database records changes of Status and Sessions.
 * The City comes from the record itself, never from the request.
 */
export async function editEvent({
  supabase,
  imageStore,
  id,
  changes: { status, image, ...fields },
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
  changes: EventEdit;
}): Promise<{ city: string; isPublished: boolean; replacedImages: string[] }> {
  const { data: event, error } = await supabase
    .from("event")
    .select("unpublished_at, image_url, layout_image_url, city!inner(slug)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<
      {
        unpublished_at: string | null;
        image_url: string | null;
        layout_image_url: string | null;
        city: { slug: string };
      },
      { merge: false }
    >();
  if (error) throw error;
  if (!event) throw new EventNotFound();
  const city = event.city.slug;

  await withImages({ supabase, imageStore, city, images: { flyer: image, layout: fields.layoutImage } }, async (urls) => {
    const payload = await buildEventPayload(supabase, {
      ...fields,
      city,
      imageUrl: urls.flyer,
      layoutImageUrl: urls.layout,
    });
    const { error } = await supabase.rpc("update_event", { target_event: id, changes: { ...payload, status } });
    if (error?.code === NOT_FOUND) throw new EventNotFound();
    if (error) throw error.code === RLS_DENIED ? new PermissionDenied() : error;
  });
  const replacedImages = [
    image !== undefined && event.image_url,
    fields.layoutImage !== undefined && event.layout_image_url,
  ].filter((url) => typeof url === "string");
  return { city, isPublished: event.unpublished_at === null, replacedImages };
}

/** Takes the Event out of the agenda and of its public page, or puts it back. The record stays. */
export async function setEventPublished({
  supabase,
  clock,
  id,
  published,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  id: number;
  published: boolean;
}): Promise<void> {
  const { data, error } = await supabase
    .from("event")
    .update({ unpublished_at: published ? null : clock.now().toISOString() })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (data.length === 0) throw new EventNotFound();
}
