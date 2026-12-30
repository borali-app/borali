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
  origin: { type: "post"; profile: string } | { type: "submission"; producer: string; isChange: boolean };
};

type DraftSession = { start: string; end: string | null };

/** Whether every Session of the Draft is over at this wall-clock time ("2026-12-05T20:00"), as the agenda sees it. */
export function isDraftOver({ sessions }: Pick<QueuedDraft, "sessions">, now: string): boolean {
  if (sessions.length === 0) return false;
  return sessions.every(({ start, end }) => {
    // 0:00 is also what the extraction gives when the post tells only the days: it goes through the last one.
    const last = end ?? start;
    return start.endsWith("T00:00") && last.endsWith("T00:00") ? last.slice(0, 10) < now.slice(0, 10) : last < now;
  });
}

/** Where the Draft came from, and who the Event credits. */
export type DraftOrigin =
  /** The image the Draft came from is the first. */
  | { type: "post"; profile: string; link: string | null; caption: string | null; imageUrls: string[] }
  | {
      type: "submission";
      producer: { id: number; name: string };
      submittedAt: Date;
      imageUrls: string[];
      layoutUrl: string | null;
      /** When it asks to change an Event: which fields, with the values in the Draft, except the Status. */
      change: RequestedChange | null;
    };

export type RequestedChange = { eventId: number; fields: string[]; status: EventStatus | null };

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
  origin: DraftOrigin;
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
  /** Either this or the submission. */
  collected_post: { profile: string; link: string | null; caption: string | null; images: string[] } | null;
  submission: {
    submitted_at: string;
    images: string[];
    layout_image: string | null;
    producer: { id: number; name: string };
    target_event_id: number | null;
    changed_fields: string[] | null;
    proposed_status: EventStatus | null;
  } | null;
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
    .select("id, title, sessions, collected_post(profile), submission(target_event_id, producer(name)), city!inner(slug)")
    .eq("city.slug", city)
    .order("id")
    .overrideTypes<Pick<DraftRow, "id" | "title" | "sessions" | "collected_post" | "submission">[], { merge: false }>();
  if (error) throw error;
  return data
    .map((row) => ({
      id: row.id,
      title: row.title,
      firstSession: row.sessions.map((session) => session.start).sort()[0] ?? null,
      sessions: row.sessions,
      origin: row.submission
        ? { type: "submission" as const, producer: row.submission.producer.name, isChange: row.submission.target_event_id !== null }
        : { type: "post" as const, profile: row.collected_post!.profile },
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
      "id, title, description, format, categories, venue_text, sessions, age_rating, kids_area, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact, accessibility, socials, image_index, city(slug), collected_post(profile, link, caption, images), submission(submitted_at, images, layout_image, target_event_id, changed_fields, proposed_status, producer(id, name))",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<DraftRow, { merge: false }>();
  if (error) throw error;
  if (!data) return null;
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
    origin: await draftOrigin(imageStore, data),
  };
}

async function draftOrigin(imageStore: ImageStore, draft: DraftRow): Promise<DraftOrigin> {
  const urls = (paths: string[]) => Promise.all(paths.map((path) => imageStore.postImageUrl(path)));
  if (draft.submission) {
    const { producer, submitted_at, images, layout_image, target_event_id, changed_fields, proposed_status } = draft.submission;
    return {
      type: "submission",
      producer,
      submittedAt: new Date(submitted_at),
      imageUrls: await urls(images),
      layoutUrl: layout_image && (await imageStore.postImageUrl(layout_image)),
      change: target_event_id === null ? null : { eventId: target_event_id, fields: changed_fields ?? [], status: proposed_status },
    };
  }
  const { profile, link, caption, images } = draft.collected_post!;
  const flyer = flyerOf(images, draft.image_index);
  const ordered = flyer ? [flyer, ...images.filter((path) => path !== flyer)] : [];
  return { type: "post", profile, link, caption, imageUrls: await urls(ordered) };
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
  const { flyer, layout, ...reviewed } = await draftImages(supabase, id);
  const layoutUrl = !input.layoutImage && layout ? await imageStore.publishFlyer(layout) : undefined;
  const imageUrl = flyer ? await imageStore.publishFlyer(flyer) : null;
  const event = await withImages({ supabase, imageStore, city: input.city, images: { layout: input.layoutImage } }, async (urls) => {
    const { data, error } = await supabase.rpc("approve_draft", {
      draft_id: id,
      input: await buildEventPayload(supabase, { ...input, imageUrl, layoutImageUrl: layoutUrl ?? urls.layout }),
    });
    if (error) throw reviewError(error);
    return data as number;
  });
  await deleteReviewedImages({ supabase, imageStore, ...reviewed });
  return { id: event };
}

/**
 * The Draft repeats an already published Event: the Post becomes one more source of it, or whoever sent it one more of
 * its Producers, and nothing else changes.
 */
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
  const reviewed = await draftImages(supabase, id);
  const { error } = await supabase.rpc("approve_as_duplicate", { draft_id: id, target_event: eventId });
  if (error) throw reviewError(error);
  await deleteReviewedImages({ supabase, imageStore, ...reviewed });
}

export type EventChanges = Partial<Omit<EventInput, "city" | "imageUrl">> & {
  status?: EventStatus;
  /** Replaces the Event's image with the one the Draft came from. */
  flyer?: boolean;
};

/** Applies to the published Event only the changes the Curator chose, and credits the Draft's origin. */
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
  const { flyer, layout, ...reviewed } = await draftImages(supabase, id);
  const layoutUrl = fields.layoutImage === null && layout ? await imageStore.publishFlyer(layout) : undefined;
  const imageUrl = useFlyer && flyer ? await imageStore.publishFlyer(flyer) : undefined;
  await withImages({ supabase, imageStore, city, images: { layout: fields.layoutImage } }, async (urls) => {
    const { error } = await supabase.rpc("approve_as_update", {
      draft_id: id,
      target_event: eventId,
      changes: { ...(await buildEventPayload(supabase, { ...fields, city, imageUrl, layoutImageUrl: layoutUrl ?? urls.layout })), status },
    });
    if (error) throw reviewError(error);
  });
  await deleteReviewedImages({ supabase, imageStore, ...reviewed });
}

export class MissingReason extends Error {
  constructor() {
    super("Escreva o motivo da recusa: o Produtor cultural vai lê-lo.");
  }
}

export async function rejectDraft({
  supabase,
  imageStore,
  id,
  reason = "",
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  id: number;
  /** For the Producer who sent it. */
  reason?: string;
}): Promise<void> {
  const reviewed = await draftImages(supabase, id);
  if (reviewed.postId === null && !reason.trim()) throw new MissingReason();
  const { error } = await supabase.rpc("reject_draft", { draft_id: id, reason: reason.trim() || null });
  if (error) throw reviewError(error);
  await deleteReviewedImages({ supabase, imageStore, ...reviewed });
}

/** Rejects them all at once, skipping those already reviewed and those sent by Producers, which need a reason. Returns how many were rejected. */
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
    .not("post_id", "is", null)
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

type ReviewedImages = {
  /** null for a submission, which has a single Draft. */
  postId: number | null;
  /** All of them, the layout included. */
  images: string[];
};

async function draftImages(
  supabase: SupabaseClient,
  id: number,
): Promise<ReviewedImages & { flyer: string | null; layout: string | null }> {
  const { data, error } = await supabase
    .from("draft")
    .select("post_id, image_index, collected_post(images), submission(images, layout_image)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<
      {
        post_id: number | null;
        image_index: number;
        collected_post: { images: string[] } | null;
        submission: { images: string[]; layout_image: string | null } | null;
      },
      { merge: false }
    >();
  if (error) throw error;
  if (!data) throw new DraftNotFound();
  const { images, layout_image: layout = null } = data.submission ?? { images: data.collected_post!.images };
  return {
    postId: data.post_id,
    images: layout ? [...images, layout] : images,
    flyer: flyerOf(images, data.image_index),
    layout,
  };
}

const flyerOf = (images: string[], index: number): string | null => images[index] ?? images[0] ?? null;

/** Once the last Draft is reviewed, the origin's images are no longer read: approved Events have a public copy. */
async function deleteReviewedImages({
  supabase,
  imageStore,
  postId,
  images,
}: { supabase: SupabaseClient; imageStore: ImageStore } & ReviewedImages) {
  if (images.length === 0) return;
  if (postId === null) return imageStore.deletePostImages(images);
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
