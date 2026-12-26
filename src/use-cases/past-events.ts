import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import type { ImageStore } from "./images";

const IMAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const CLEANUP_BATCH = 200;

/** Matches the Sessions not over at the instant; same rule as the agenda: no end, over once it starts. */
export const notOverAt = (instant: Date) =>
  `ends_at.gte.${instant.toISOString()},and(ends_at.is.null,starts_at.gte.${instant.toISOString()})`;

type SessionTimes = { starts_at: string; ends_at: string | null };

/** Start of the next Session or, when all are over, of the last one. */
export function nextOrLast(sessions: SessionTimes[], now: Date): Date | null {
  if (sessions.length === 0) return null;
  const starts = (list: SessionTimes[]) => list.map(({ starts_at }) => Date.parse(starts_at));
  const upcoming = sessions.filter(({ starts_at, ends_at }) => new Date(ends_at ?? starts_at) >= now);
  return new Date(upcoming.length > 0 ? Math.min(...starts(upcoming)) : Math.max(...starts(sessions)));
}

/**
 * Deletes the images of Events over for more than 7 days, to save storage. Runs with the secret key, from the cron.
 * Postponed Events and those with a paused Recurrence keep theirs: they are waiting for new dates.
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
    .select("id, image_url, layout_image_url, session!inner(id), current:session(), paused:recurrence()")
    .neq("status", "postponed")
    .or("image_url.not.is.null,layout_image_url.not.is.null")
    .or(notOverAt(limit), { referencedTable: "current" })
    .is("current", null)
    .eq("paused.paused", true)
    .is("paused", null)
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
  if (name && !(await isInUse(supabase, url, id))) await imageStore.deletePublishedImage(name);
  const { error } = await supabase.from("event").update({ [column]: null }).eq("id", id).eq(column, url);
  if (error) throw error;
}

/**
 * Deletes published images that an edit replaced, unless an Event still shows them. Needs the secret key: with a
 * Curator's session, RLS would hide the use by another City.
 */
export async function removeUnusedImages({
  supabase,
  imageStore,
  urls,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  urls: string[];
}): Promise<void> {
  for (const url of urls) {
    const name = imageStore.publishedImageName(url);
    if (name && !(await isInUse(supabase, url))) await imageStore.deletePublishedImage(name);
  }
}

/** Drafts from the same image of a Post become Events that share the file. */
async function isInUse(supabase: SupabaseClient, url: string, exceptEvent?: number): Promise<boolean> {
  for (const column of ["image_url", "layout_image_url"]) {
    let query = supabase.from("event").select("id", { count: "exact", head: true }).eq(column, url);
    if (exceptEvent !== undefined) query = query.neq("id", exceptEvent);
    const { count, error } = await query;
    if (error) throw error;
    // Without a count, assume it is in use: deleting is the step that cannot be undone.
    if (count !== 0) return true;
  }
  return false;
}
