import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventStatus } from "./get-agenda";
import { buildEventPayload, saveError, withImages, type EventInput } from "./create-event";
import type { LineupItem } from "@/lib/lineup";
import type { ageRatings, accessibilityFeatures, ExtractionFailure, parkingOptions } from "./extract-drafts";
import type { ImageStore } from "./images";

export type PostStatus = "pending" | "processed" | "discarded";
export type AgeRating = (typeof ageRatings)[number];
export type ParkingOption = (typeof parkingOptions)[number];
export type AccessibilityFeature = (typeof accessibilityFeatures)[number];

export type QueuedDraft = {
  id: number;
  title: string;
  firstSession: string | null;
  sessions: DraftSession[];
  profile: string;
};

type DraftSession = { start: string; end: string | null };

/** Whether every Session of the Draft is over at this wall-clock time ("2026-12-05T20:00"), as the agenda sees it. */
export function isDraftOver({ sessions }: Pick<QueuedDraft, "sessions">, now: string): boolean {
  if (sessions.length === 0) return false;
  return sessions.every(({ start, end }) => {
    if (end) return end < now;
    // 0:00 is also what the extraction gives when the post does not tell the time.
    return start.endsWith("T00:00") ? start.slice(0, 10) < now.slice(0, 10) : start < now;
  });
}

export type Draft = {
  id: number;
  city: string;
  title: string;
  description: string;
  format: string | null;
  categories: string[];
  venue: string | null;
  sessions: { start: string; end: string | null }[];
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
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  /** The image the Draft came from is the first. */
  post: { profile: string; link: string | null; caption: string | null; imageUrls: string[] };
};

export type ListedPost = {
  id: number;
  profile: string;
  link: string | null;
  status: PostStatus;
  collectedAt: Date;
  /** Why the last extraction did not work, while the Post is pending. */
  extractionFailure: ExtractionFailure | null;
};

type DraftRow = {
  id: number;
  title: string;
  description: string;
  format: string | null;
  categories: string[];
  venue_text: string | null;
  sessions: { start: string; end: string | null }[];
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
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  city: { slug: string };
  collected_post: { profile: string; link: string | null; caption: string | null; images: string[] };
  image_index: number;
};

/** The City's Review queue, by first Session; Drafts without a Session go last. */
export async function listReviewQueue({
  supabase,
  city,
}: {
  supabase: SupabaseClient;
  city: string;
}): Promise<QueuedDraft[]> {
  const { data, error } = await supabase
    .from("draft")
    .select("id, title, sessions, collected_post(profile), city!inner(slug)")
    .eq("city.slug", city)
    .order("id")
    .overrideTypes<Pick<DraftRow, "id" | "title" | "sessions" | "collected_post">[], { merge: false }>();
  if (error) throw error;
  return data
    .map((row) => ({
      id: row.id,
      title: row.title,
      firstSession: row.sessions.map((session) => session.start).sort()[0] ?? null,
      sessions: row.sessions,
      profile: row.collected_post.profile,
    }))
    .sort((a, b) => (a.firstSession ?? "\uffff").localeCompare(b.firstSession ?? "\uffff"));
}

export async function getDraft({
  supabase,
  imageStore,
  id,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
}): Promise<Draft | null> {
  const { data, error } = await supabase
    .from("draft")
    .select(
      "id, title, description, format, categories, venue_text, sessions, age_rating, kids_area, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact, accessibility, socials, image_index, city(slug), collected_post(profile, link, caption, images)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<DraftRow, { merge: false }>();
  if (error) throw error;
  if (!data) return null;
  const post = data.collected_post;
  const flyer = flyerOf(post.images, data.image_index);
  const images = flyer ? [flyer, ...post.images.filter((path) => path !== flyer)] : [];
  return {
    id: data.id,
    city: data.city.slug,
    title: data.title,
    description: data.description,
    format: data.format,
    categories: data.categories,
    venue: data.venue_text,
    sessions: data.sessions,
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
    accessibility: data.accessibility,
    socials: data.socials,
    post: {
      profile: post.profile,
      link: post.link,
      caption: post.caption,
      imageUrls: await Promise.all(images.map((path) => imageStore.postImageUrl(path))),
    },
  };
}

export async function listPosts({
  supabase,
  city,
}: {
  supabase: SupabaseClient;
  city: string;
}): Promise<ListedPost[]> {
  const { data, error } = await supabase
    .from("collected_post")
    .select("id, profile, link, status, collected_at, extraction_failure, city!inner(slug)")
    .eq("city.slug", city)
    // Pending first (enum order), so that "Extrair de novo" does not drop off the list.
    .order("status")
    .order("collected_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data.map((post) => ({
    id: post.id,
    profile: post.profile,
    link: post.link,
    status: post.status,
    collectedAt: new Date(post.collected_at),
    extractionFailure: post.extraction_failure,
  }));
}

const NOT_FOUND = "P0002";

export class DraftNotFound extends Error {
  constructor() {
    super("Rascunho não encontrado. Talvez outra pessoa já tenha feito a Revisão.");
  }
}

/** Publishes the Draft corrected by the Curator as a new Event, with the flyer copied to public storage. */
export async function approveDraft({
  supabase,
  imageStore,
  id,
  input,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
  input: Omit<EventInput, "imageUrl">;
}): Promise<{ id: number }> {
  const { postId, images, flyer } = await draftPost(supabase, id);
  const imageUrl = flyer ? await imageStore.publishFlyer(flyer) : null;
  const event = await withImages({ supabase, imageStore, city: input.city, images: { layout: input.layoutImage } }, async (urls) => {
    const { data, error } = await supabase.rpc("approve_draft", {
      draft_id: id,
      input: await buildEventPayload(supabase, { ...input, imageUrl, layoutImageUrl: urls.layout }),
    });
    if (error) throw reviewError(error);
    return data as number;
  });
  await deleteReviewedImages({ supabase, imageStore, postId, images });
  return { id: event };
}

/** The Draft repeats an already published Event: the Post becomes one more source of it, and nothing else changes. */
export async function approveAsDuplicate({
  supabase,
  imageStore,
  id,
  eventId,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
  eventId: number;
}): Promise<void> {
  const { postId, images } = await draftPost(supabase, id);
  const { error } = await supabase.rpc("approve_as_duplicate", { draft_id: id, target_event: eventId });
  if (error) throw reviewError(error);
  await deleteReviewedImages({ supabase, imageStore, postId, images });
}

export type EventChanges = Partial<Omit<EventInput, "city" | "imageUrl">> & {
  status?: EventStatus;
  /** Replaces the Event's image with the one the Draft came from. */
  flyer?: boolean;
};

/** Applies to the published Event only the changes the Curator chose, and credits the Post. */
export async function approveAsUpdate({
  supabase,
  imageStore,
  id,
  city,
  eventId,
  changes: { status, flyer: useFlyer, ...fields },
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
  city: string;
  eventId: number;
  changes: EventChanges;
}): Promise<void> {
  const { postId, images, flyer } = await draftPost(supabase, id);
  const imageUrl = useFlyer && flyer ? await imageStore.publishFlyer(flyer) : undefined;
  await withImages({ supabase, imageStore, city, images: { layout: fields.layoutImage } }, async (urls) => {
    const { error } = await supabase.rpc("approve_as_update", {
      draft_id: id,
      target_event: eventId,
      changes: { ...(await buildEventPayload(supabase, { ...fields, city, imageUrl, layoutImageUrl: urls.layout })), status },
    });
    if (error) throw reviewError(error);
  });
  await deleteReviewedImages({ supabase, imageStore, postId, images });
}

export async function rejectDraft({
  supabase,
  imageStore,
  id,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
}): Promise<void> {
  const { postId, images } = await draftPost(supabase, id);
  const { error } = await supabase.rpc("reject_draft", { draft_id: id });
  if (error) throw reviewError(error);
  await deleteReviewedImages({ supabase, imageStore, postId, images });
}

/** Rejects them all at once, skipping those already reviewed. Returns how many were rejected. */
export async function rejectDrafts({
  supabase,
  imageStore,
  ids,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  ids: number[];
}): Promise<number> {
  if (ids.length === 0) return 0;
  const { data: drafts, error: draftsError } = await supabase
    .from("draft")
    .select("post_id, collected_post(images)")
    .in("id", ids)
    .overrideTypes<{ post_id: number; collected_post: { images: string[] } }[], { merge: false }>();
  if (draftsError) throw draftsError;
  const imagesOf = new Map(drafts.map((draft) => [draft.post_id, draft.collected_post.images]));

  const { data: rejected, error } = await supabase.rpc("reject_drafts", { draft_ids: ids });
  if (error) throw saveError(error);
  await Promise.all(
    [...imagesOf].map(([postId, images]) => deleteReviewedImages({ supabase, imageStore, postId, images })),
  );
  return rejected;
}

async function draftPost(
  supabase: SupabaseClient,
  id: number,
): Promise<{ postId: number; images: string[]; flyer: string | null }> {
  const { data, error } = await supabase
    .from("draft")
    .select("post_id, image_index, collected_post(images)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<{ post_id: number; image_index: number; collected_post: { images: string[] } }, { merge: false }>();
  if (error) throw error;
  if (!data) throw new DraftNotFound();
  const { images } = data.collected_post;
  return { postId: data.post_id, images, flyer: flyerOf(images, data.image_index) };
}

const flyerOf = (images: string[], index: number): string | null => images[index] ?? images[0] ?? null;

/** Once the last Draft is reviewed, the Post's images are no longer read: approved Events have a public copy. */
async function deleteReviewedImages({
  supabase,
  imageStore,
  postId,
  images,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  postId: number;
  images: string[];
}) {
  if (images.length === 0) return;
  const { count, error } = await supabase
    .from("draft")
    .select("id", { count: "exact", head: true })
    .eq("post_id", postId);
  if (error) throw error;
  if (count === 0) await imageStore.deletePostImages(images);
}

function reviewError(error: { code: string; message: string }) {
  if (error.code === NOT_FOUND) return new DraftNotFound();
  return saveError(error);
}
