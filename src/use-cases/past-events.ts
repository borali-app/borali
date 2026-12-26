import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import type { EventStatus } from "./get-agenda";
import type { ImageStore } from "./images";

export type ArchivedEvent = { id: number; title: string; status: EventStatus; lastSession: Date };

const PAGE_SIZE = 50;
const IMAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const CLEANUP_BATCH = 200;

/** Matches the Sessions not over at the instant; same rule as the agenda: no end, over once it starts. */
const notOverAt = (instant: Date) =>
  `ends_at.gte.${instant.toISOString()},and(ends_at.is.null,starts_at.gte.${instant.toISOString()})`;

/** The City's Past Events, newest records first. */
export async function listPastEvents({
  supabase,
  clock,
  city,
  page = 1,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  city: string;
  page?: number;
}): Promise<{ events: ArchivedEvent[]; hasMore: boolean }> {
  const from = (page - 1) * PAGE_SIZE;
  const { data, error } = await supabase
    .from("event")
    .select("id, title, status, city!inner(slug), session!inner(starts_at), current:session()")
    .eq("city.slug", city)
    .or(notOverAt(clock.now()), { referencedTable: "current" })
    .is("current", null)
    .order("id", { ascending: false })
    // One more than the page, to know whether there is a next one.
    .range(from, from + PAGE_SIZE)
    .overrideTypes<{ id: number; title: string; status: EventStatus; session: { starts_at: string }[] }[], { merge: false }>();
  if (error) throw error;
  return {
    events: data.slice(0, PAGE_SIZE).map(({ id, title, status, session }) => ({
      id,
      title,
      status,
      lastSession: new Date(Math.max(...session.map(({ starts_at }) => Date.parse(starts_at)))),
    })),
    hasMore: data.length > PAGE_SIZE,
  };
}

/**
 * Deletes the images of Events over for more than 7 days, to save storage. Runs with the secret key, from the cron.
 * Postponed Events keep theirs: they are waiting for a new date.
 */
export async function removePastEventImages({
  supabase,
  imageStore,
  clock,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  clock: Clock;
}): Promise<{ cleaned: number; failures: number }> {
  const limit = new Date(clock.now().getTime() - IMAGE_RETENTION_MS);
  const { data, error } = await supabase
    .from("event")
    .select("id, image_url, layout_image_url, session!inner(id), current:session()")
    .neq("status", "postponed")
    .or("image_url.not.is.null,layout_image_url.not.is.null")
    .or(notOverAt(limit), { referencedTable: "current" })
    .is("current", null)
    .order("id")
    .limit(CLEANUP_BATCH)
    .overrideTypes<{ id: number; image_url: string | null; layout_image_url: string | null }[], { merge: false }>();
  if (error) throw error;

  let cleaned = 0;
  let failures = 0;
  for (const event of data) {
    try {
      await removeImage({ supabase, imageStore, id: event.id, column: "image_url", url: event.image_url });
      await removeImage({ supabase, imageStore, id: event.id, column: "layout_image_url", url: event.layout_image_url });
      cleaned++;
    } catch (error) {
      failures++;
      console.error(`Removing the images of Event ${event.id} failed`, error);
    }
  }
  return { cleaned, failures };
}

async function removeImage({
  supabase,
  imageStore,
  id,
  column,
  url,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
  column: "image_url" | "layout_image_url";
  url: string | null;
}) {
  if (!url) return;
  // null for an image hosted elsewhere: only the link goes away.
  const name = imageStore.publishedImageName(url);
  // The file goes first: if it fails, the link stays and the next run tries again.
  if (name && !(await isUsedByAnotherEvent(supabase, id, url))) await imageStore.deletePublishedImage(name);
  const { error } = await supabase.from("event").update({ [column]: null }).eq("id", id).eq(column, url);
  if (error) throw error;
}

/** Drafts from the same image of a Post become Events that share the file. */
async function isUsedByAnotherEvent(supabase: SupabaseClient, id: number, url: string): Promise<boolean> {
  for (const column of ["image_url", "layout_image_url"]) {
    const { count, error } = await supabase
      .from("event")
      .select("id", { count: "exact", head: true })
      .eq(column, url)
      .neq("id", id);
    if (error) throw error;
    // Without a count, assume it is in use: deleting is the step that cannot be undone.
    if (count !== 0) return true;
  }
  return false;
}
