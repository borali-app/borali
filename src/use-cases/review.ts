import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventStatus } from "./get-agenda";
import { buildEventPayload, RLS_DENIED, PermissionDenied, type EventInput } from "./create-event";
import type { ageRatings, accessibilityFeatures } from "./extract-drafts";
import type { ImageStore } from "./images";

export type PostStatus = "pending" | "processed" | "discarded";
export type AgeRating = (typeof ageRatings)[number];
export type AccessibilityFeature = (typeof accessibilityFeatures)[number];

export type QueuedDraft = { id: number; title: string; firstSession: string | null; profile: string };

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
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  post: { profile: string; link: string | null; caption: string | null; imageUrl: string | null };
};

export type ListedPost = { id: number; profile: string; link: string | null; status: PostStatus; collectedAt: Date };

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
  accessibility: AccessibilityFeature[] | null;
  socials: string[] | null;
  city: { slug: string };
  collected_post: { profile: string; link: string | null; caption: string | null; image: string | null };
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
      "id, title, description, format, categories, venue_text, sessions, age_rating, kids_area, is_free, accessibility, socials, city(slug), collected_post(profile, link, caption, image)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<DraftRow, { merge: false }>();
  if (error) throw error;
  if (!data) return null;
  const post = data.collected_post;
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
    accessibility: data.accessibility,
    socials: data.socials,
    post: {
      profile: post.profile,
      link: post.link,
      caption: post.caption,
      imageUrl: post.image ? await imageStore.postImageUrl(post.image) : null,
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
    .select("id, profile, link, status, collected_at, city!inner(slug)")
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
  const { postId, image } = await draftPost(supabase, id);
  const imageUrl = image ? await imageStore.publishFlyer(image) : null;
  const { data: event, error: approvalError } = await supabase.rpc("approve_draft", {
    draft_id: id,
    input: await buildEventPayload(supabase, { ...input, imageUrl }),
  });
  if (approvalError) throw reviewError(approvalError);
  await deleteReviewedFlyer({ supabase, imageStore, postId, image });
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
  const { postId, image } = await draftPost(supabase, id);
  const { error } = await supabase.rpc("approve_as_duplicate", { draft_id: id, target_event: eventId });
  if (error) throw reviewError(error);
  await deleteReviewedFlyer({ supabase, imageStore, postId, image });
}

export type EventChanges = Partial<Omit<EventInput, "city" | "imageUrl">> & {
  status?: EventStatus;
  /** Replaces the Event's image with the Post's flyer. */
  flyer?: boolean;
};

/** Applies to the published Event only the changes the Curator chose, and credits the Post. */
export async function approveAsUpdate({
  supabase,
  imageStore,
  id,
  city,
  eventId,
  changes: { status, flyer, ...fields },
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
  city: string;
  eventId: number;
  changes: EventChanges;
}): Promise<void> {
  const { postId, image } = await draftPost(supabase, id);
  const imageUrl = flyer && image ? await imageStore.publishFlyer(image) : undefined;
  const { error } = await supabase.rpc("approve_as_update", {
    draft_id: id,
    target_event: eventId,
    changes: { ...(await buildEventPayload(supabase, { ...fields, city, imageUrl })), status },
  });
  if (error) throw reviewError(error);
  await deleteReviewedFlyer({ supabase, imageStore, postId, image });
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
  const { postId, image } = await draftPost(supabase, id);
  const { error } = await supabase.rpc("reject_draft", { draft_id: id });
  if (error) throw reviewError(error);
  await deleteReviewedFlyer({ supabase, imageStore, postId, image });
}

async function draftPost(supabase: SupabaseClient, id: number): Promise<{ postId: number; image: string | null }> {
  const { data, error } = await supabase
    .from("draft")
    .select("post_id, collected_post(image)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<{ post_id: number; collected_post: { image: string | null } }, { merge: false }>();
  if (error) throw error;
  if (!data) throw new DraftNotFound();
  return { postId: data.post_id, image: data.collected_post.image };
}

/** Once the last Draft is reviewed, the Post's flyer is no longer read: approved Events have a public copy. */
async function deleteReviewedFlyer({
  supabase,
  imageStore,
  postId,
  image,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  postId: number;
  image: string | null;
}) {
  if (!image) return;
  const { count, error } = await supabase
    .from("draft")
    .select("id", { count: "exact", head: true })
    .eq("post_id", postId);
  if (error) throw error;
  if (count === 0) await imageStore.deletePostImage(image);
}

function reviewError(error: { code: string }) {
  if (error.code === NOT_FOUND) return new DraftNotFound();
  if (error.code === RLS_DENIED) return new PermissionDenied();
  return error;
}
