import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { LineupItem } from "@/lib/lineup";
import { instantInZone } from "@/lib/time-zone";
import type { ImageStore } from "./images";
import { DuplicateProducer, isDuplicateProducer, producerPayload, type EventProducer } from "./producers";
import { recurrencePayload, type Frequency } from "./recurrence";
import type { FoundVenue } from "./search-venues";
import type { AgeRating, AccessibilityFeature, ParkingOption } from "./review";

export type EventVenue =
  | { type: "text"; text: string }
  | { type: "saved"; id: number }
  | { type: "found"; venue: FoundVenue; region: string | null };

export type EventInput = {
  city: string;
  title: string;
  description?: string;
  imageUrl?: string | null;
  format: string;
  categories: string[];
  venue: EventVenue;
  sessions: { start: string; end?: string }[];
  /** Only when creating: repeats the first Session. Later, see changeRecurrence. */
  recurrence?: { frequency: Frequency; until: string | null };
  /** null = "not informed". */
  ageRating?: AgeRating | null;
  kidsArea?: boolean | null;
  /** About the ticket only, regardless of a cover charge. */
  isFree?: boolean | null;
  /** In reais, only when paid. Without a maximum, it is a single price. */
  priceMin?: number | null;
  priceMax?: number | null;
  coverCharge?: number | null;
  ticketUrl?: string | null;
  lineup?: LineupItem[] | null;
  parking?: ParkingOption[] | null;
  /** In the order to show. */
  producers?: EventProducer[];
  contact?: string | null;
  layoutImage?: Blob | null;
  accessibility?: AccessibilityFeature[] | null;
  socials?: string[] | null;
};

export const RLS_DENIED = "42501";

export class PermissionDenied extends Error {
  constructor(message = "Você não tem permissão para curar esta Cidade.") {
    super(message);
  }
}

export async function createEvent({
  supabase,
  imageStore,
  input,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  input: EventInput;
}): Promise<{ id: number }> {
  return withImages({ supabase, imageStore, city: input.city, images: { layout: input.layoutImage } }, async (urls) => {
    const { data: id, error } = await supabase.rpc("create_event", {
      input: await buildEventPayload(supabase, { ...input, layoutImageUrl: urls.layout }),
    });
    if (error) throw saveError(error);
    return { id };
  });
}

/** What the Curator can act on, from the database's refusal to save an Event. */
export function saveError(error: { code: string; message: string }) {
  if (error.code === RLS_DENIED) return new PermissionDenied();
  return isDuplicateProducer(error) ? new DuplicateProducer() : error;
}

type ImageInput = Blob | null | undefined;

/** Publishes the new images and takes them back when the Event is not saved. null and undefined pass through. */
export async function withImages<Key extends string, T>(
  {
    supabase,
    imageStore,
    city,
    images,
  }: { supabase: SupabaseClient; imageStore: ImageStore; city: string; images: Record<Key, ImageInput> },
  save: (urls: Record<Key, string | null | undefined>) => Promise<T>,
): Promise<T> {
  const entries = Object.entries(images) as [Key, ImageInput][];
  // The storage does not go through RLS: without this, anyone could put an image in the public bucket.
  if (entries.some(([, image]) => image)) await requireCurator(supabase, city);

  const published: string[] = [];
  try {
    const urls = {} as Record<Key, string | null | undefined>;
    for (const [key, image] of entries) {
      if (!image) {
        urls[key] = image;
        continue;
      }
      const name = `${key}-${randomUUID()}.webp`;
      urls[key] = await imageStore.publishImage(name, {
        bytes: new Uint8Array(await image.arrayBuffer()),
        type: image.type,
      });
      published.push(name);
    }
    return await save(urls);
  } catch (error) {
    for (const name of published) await imageStore.deletePublishedImage(name);
    throw error;
  }
}

async function requireCurator(supabase: SupabaseClient, slug: string): Promise<void> {
  const { data: city, error } = await supabase.from("city").select("id").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!city) throw new PermissionDenied();
  const { data: allowed, error: checkError } = await supabase.rpc("can_curate", { city: city.id });
  if (checkError && checkError.code !== RLS_DENIED) throw checkError;
  if (allowed !== true) throw new PermissionDenied();
}

/** Resolves Format, Categories and Venue and converts the Sessions from the City's time zone. Returns only the given fields. */
export async function buildEventPayload(
  supabase: SupabaseClient,
  input: Pick<EventInput, "city"> & Partial<EventInput> & { layoutImageUrl?: string | null },
): Promise<Record<string, unknown>> {
  const city = await fetchOne(
    supabase.from("city").select("id, time_zone").eq("slug", input.city).maybeSingle(),
  );
  const payload: Record<string, unknown> = {
    city_id: city.id,
    title: input.title,
    description: input.description,
    image_url: input.imageUrl,
    age_rating: input.ageRating,
    kids_area: input.kidsArea,
    is_free: input.isFree,
    // Only a paid Event has a price.
    price_min: input.isFree === undefined || input.isFree === false ? input.priceMin : null,
    price_max: input.isFree === undefined || input.isFree === false ? input.priceMax : null,
    cover_charge: input.coverCharge,
    ticket_url: input.ticketUrl,
    lineup: input.lineup,
    parking: input.parking,
    producers: input.producers?.map(producerPayload),
    contact: input.contact,
    layout_image_url: input.layoutImageUrl,
    accessibility: input.accessibility,
    socials: input.socials,
  };
  if (input.format !== undefined) {
    const format = await fetchOne(supabase.from("format").select("id").eq("name", input.format).maybeSingle());
    payload.format_id = format.id;
  }
  if (input.categories) {
    const { data: categories, error } = await supabase.from("category").select("id").in("name", input.categories);
    if (error) throw error;
    payload.categories = categories.map((category) => category.id);
  }
  if (input.venue) {
    payload.venue_id = input.venue.type === "text" ? null : await venueId(supabase, city.id, input.venue);
    payload.venue_text = input.venue.type === "text" ? input.venue.text : null;
  }
  if (input.sessions) {
    const toIso = (wallTime: string) => instantInZone(wallTime, city.time_zone).toISOString();
    payload.sessions = input.sessions.map((session) => ({
      start: toIso(session.start),
      end: session.end ? toIso(session.end) : null,
    }));
    if (input.recurrence) {
      const [{ start, end }] = input.sessions.toSorted((a, b) => a.start.localeCompare(b.start));
      payload.recurrence = recurrencePayload({ ...input.recurrence, start, end: end ?? null });
    }
  }
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
}

async function venueId(
  supabase: SupabaseClient,
  cityId: number,
  venue: Exclude<EventVenue, { type: "text" }>,
): Promise<number> {
  if (venue.type === "saved") return venue.id;

  const { data: existing, error } = await supabase
    .from("venue")
    .select("id")
    .eq("city_id", cityId)
    .eq("google_place_id", venue.venue.googlePlaceId)
    .maybeSingle();
  if (error) throw error;
  if (existing) return existing.id;

  const region = venue.region
    ? await fetchOne(
        supabase.from("region").select("id").eq("city_id", cityId).eq("name", venue.region).maybeSingle(),
      )
    : null;
  const { data: created, error: createError } = await supabase
    .from("venue")
    .insert({
      city_id: cityId,
      region_id: region?.id ?? null,
      google_place_id: venue.venue.googlePlaceId,
      name: venue.venue.name,
      address: venue.venue.address,
      municipality: venue.venue.municipality,
      latitude: venue.venue.latitude,
      longitude: venue.venue.longitude,
    })
    .select("id")
    .single();
  if (createError) throw createError.code === RLS_DENIED ? new PermissionDenied() : createError;
  return created.id;
}

async function fetchOne<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw error;
  if (!data) throw new Error("not found");
  return data;
}
