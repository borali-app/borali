import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { ExtractionFailed, extractDrafts, type DraftExtractor } from "./extract-drafts";
import type { ImageStore } from "./images";
import type { InstagramClient } from "./instagram";
import { InvalidPost, registerPostByLink } from "./register-post";

/** Posts older than this are left out of a new profile's first collection. */
const COLLECTION_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Registers the new Posts of the City's authorized Source Profiles (ADR 0001).
 * Runs with the secret key, from the cron; a profile's failure is recorded on it and does not stop the others.
 */
export async function collectPosts({
  supabase,
  imageStore,
  instagram,
  clock,
  city,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  instagram: InstagramClient;
  clock: Clock;
  city: string;
}): Promise<{ added: number; failures: number }> {
  const { data: profiles, error } = await supabase
    .from("source_profile")
    .select("id, username, city!inner(slug)")
    .eq("city.slug", city)
    .eq("state", "authorized")
    .order("id");
  if (error) throw error;

  let added = 0;
  let failures = 0;
  for (const profile of profiles) {
    const now = clock.now();
    try {
      added += await collectProfile({ supabase, imageStore, instagram, city, username: profile.username, now });
      await updateProfile(supabase, profile.id, { collected_at: now.toISOString(), failure: null, failed_at: null });
    } catch (error) {
      failures++;
      console.error(`Collection of @${profile.username} failed`, error);
      const failure = error instanceof Error ? error.message.slice(0, 300) : "Erro desconhecido.";
      await updateProfile(supabase, profile.id, { failure, failed_at: now.toISOString() });
    }
  }
  return { added, failures };
}

async function collectProfile({
  supabase,
  imageStore,
  instagram,
  city,
  username,
  now,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  instagram: InstagramClient;
  city: string;
  username: string;
  now: Date;
}): Promise<number> {
  const since = now.getTime() - COLLECTION_WINDOW_MS;
  const recentPosts = (await instagram.recentPosts(username)).filter(
    (post) => post.imageUrls.length > 0 && Date.parse(post.publishedAt) >= since,
  );
  if (recentPosts.length === 0) return 0;

  const { data: seen, error } = await supabase
    .from("collected_post")
    .select("instagram_id")
    .in("instagram_id", recentPosts.map((post) => post.code));
  if (error) throw error;
  const seenCodes = new Set(seen.map((seenPost) => seenPost.instagram_id));

  let added = 0;
  for (const post of recentPosts.filter((recentPost) => !seenCodes.has(recentPost.code))) {
    try {
      const registered = await registerPostByLink({
        supabase,
        imageStore,
        input: {
          city,
          link: `https://www.instagram.com/p/${post.code}/`,
          profile: username,
          caption: post.caption,
          images: await Promise.all(post.imageUrls.map((url) => instagram.downloadImage(url))),
        },
      });
      if ("id" in registered) added++;
    } catch (error) {
      // Image format or size not accepted: the Curator can still paste the link with the images.
      if (!(error instanceof InvalidPost)) throw error;
      console.warn(`Post ${post.code} from @${username} skipped: ${error.message}`);
    }
  }
  return added;
}

async function updateProfile(supabase: SupabaseClient, id: number, change: Record<string, unknown>) {
  const { error } = await supabase.from("source_profile").update(change).eq("id", id);
  if (error) throw error;
}

/** Extracts the City's pending Posts, oldest to newest, until the deadline. The rest is left for the next run. */
export async function extractPending({
  supabase,
  imageStore,
  extractor,
  clock,
  city,
  deadline,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  extractor: DraftExtractor;
  clock: Clock;
  city: string;
  deadline: Date;
}): Promise<{ extracted: number; failures: number }> {
  const { data: pending, error } = await supabase
    .from("collected_post")
    .select("id, city!inner(slug)")
    .eq("city.slug", city)
    .eq("status", "pending")
    .neq("images", "{}")
    .order("id");
  if (error) throw error;

  let extracted = 0;
  let failures = 0;
  for (const { id } of pending) {
    if (clock.now() >= deadline) break;
    try {
      await extractDrafts({ supabase, imageStore, extractor, clock, postId: id });
      extracted++;
    } catch (error) {
      failures++;
      console.error(`Extraction of Post ${id} failed`, error);
      // The next ones would fail just the same.
      if (error instanceof ExtractionFailed && ["no-credit", "misconfigured"].includes(error.reason)) break;
    }
  }
  return { extracted, failures };
}
