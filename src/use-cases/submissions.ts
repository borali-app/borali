import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Clock } from "@/lib/clock";
import { TERMS_VERSION } from "@/lib/terms";
import { wallTimeInZone } from "@/lib/time-zone";
import { buildEventPayload, PermissionDenied, RLS_DENIED } from "./create-event";
import { accessibilityFeatures, ageRatings, parkingOptions, wallTime } from "./extract-drafts";
import type { ImageStore } from "./images";
import { listOwnProducers } from "./producer-accounts";
import type { Producer } from "./producers";
import { isDraftOver } from "./review";

/** With a message for the Producer. */
export class InvalidSubmission extends Error {}

const line = z.string().trim().min(1).max(300);
const money = z.number().min(0).max(99_999_999).nullable();

/** What a Producer sends is not trusted: the form asks for the same, but anyone signed in can call the server. */
export const submissionSchema = z.object({
  title: line,
  description: z.string().trim().min(1).max(5000),
  format: line,
  categories: z.array(line).min(1).max(30),
  venue: z.object({ name: line, address: line }),
  sessions: z
    .array(z.object({ start: wallTime, end: wallTime.nullable() }).refine(({ start, end }) => !end || end > start))
    .min(1)
    .max(200),
  ageRating: z.enum(ageRatings),
  kidsArea: z.boolean(),
  isFree: z.boolean(),
  priceMin: money,
  priceMax: money,
  coverCharge: money,
  ticketUrl: z.string().max(2000).regex(/^https?:\/\//i).nullable(),
  lineup: z.array(z.object({ time: z.string().max(5).nullable(), name: line })).max(100).nullable(),
  parking: z.array(z.enum(parkingOptions)).nullable(),
  /** Empty: none of them. */
  accessibility: z.array(z.enum(accessibilityFeatures)),
  contact: line.nullable(),
  socials: z.array(line).min(1).max(20),
});

export type SubmissionInput = z.input<typeof submissionSchema> & {
  producerId: number;
  flyer: Blob | null;
  layoutImage: Blob | null;
  /** The version of the terms the person read. */
  termsVersion: string;
};

/** The Producer, if the signed-in person takes care of it and accepted the current terms. */
export async function requireSender({
  supabase,
  producerId,
  termsVersion,
}: {
  supabase: SupabaseClient;
  producerId: number;
  termsVersion: string;
}): Promise<{ producer: Producer; email: string | undefined }> {
  const [producers, { data }] = await Promise.all([listOwnProducers({ supabase }), supabase.auth.getClaims()]);
  const producer = producers.find(({ id }) => id === producerId);
  if (!producer) throw new PermissionDenied("Você não tem acesso a esta página de Produtor cultural.");
  if (termsVersion !== TERMS_VERSION) {
    throw new InvalidSubmission("Leia e aceite a versão atual dos termos de uso. Recarregue a página para vê-la.");
  }
  return { producer, email: data?.claims.email };
}

/** Both come from lists that the Admin keeps. */
export async function checkFormatAndCategories(
  admin: SupabaseClient,
  { format, categories }: { format?: string; categories?: string[] },
): Promise<void> {
  if (format !== undefined) {
    const { data, error } = await admin.from("format").select("name").eq("name", format);
    if (error) throw error;
    if (data.length === 0) throw new InvalidSubmission("Escolha o Formato na lista.");
  }
  if (categories !== undefined) {
    const { data, error } = await admin.from("category").select("name").in("name", categories);
    if (error) throw error;
    if (data.length < new Set(categories).size) throw new InvalidSubmission("Escolha as Categorias na lista.");
  }
}

export const venueText = ({ name, address }: { name: string; address: string }) => `${name}, ${address}`;

type StoredImages = Record<"flyerPath" | "layoutPath" | "flyerUrl" | "layoutUrl", string | null>;

/** Stores the images in private or, with `publish`, also makes the public copies. Takes them all back if saving fails. */
export async function withSubmissionImages<T>(
  {
    imageStore,
    flyer,
    layoutImage,
    publish,
  }: { imageStore: ImageStore; flyer: Blob | null; layoutImage: Blob | null; publish: boolean },
  save: (images: StoredImages) => Promise<T>,
): Promise<T> {
  const stored: string[] = [];
  const store = async (image: Blob | null) => {
    if (!image) return null;
    const bytes = new Uint8Array(await image.arrayBuffer());
    const path = await imageStore.storePostImage(`submission-${randomUUID()}.webp`, { bytes, type: image.type });
    stored.push(path);
    return path;
  };
  const published: string[] = [];
  const makePublic = async (path: string | null) => {
    if (!path || !publish) return null;
    const url = await imageStore.publishFlyer(path);
    published.push(url);
    return url;
  };
  let saved: T;
  try {
    const flyerPath = await store(flyer);
    const layoutPath = await store(layoutImage);
    saved = await save({
      flyerPath,
      layoutPath,
      flyerUrl: await makePublic(flyerPath),
      layoutUrl: await makePublic(layoutPath),
    });
  } catch (error) {
    for (const url of published) {
      const name = imageStore.publishedImageName(url);
      if (name) await imageStore.deletePublishedImage(name);
    }
    if (stored.length > 0) await imageStore.deletePostImages(stored);
    throw error;
  }
  // The Event is live with its own copies.
  if (publish && stored.length > 0) await imageStore.deletePostImages(stored).catch(console.error);
  return saved;
}

/** Sends an Event to the Review or, from a verified Producer, straight to the agenda. `admin` writes, since accounts have no permission to: here is where they are checked. */
export async function submitEvent({
  supabase,
  admin,
  imageStore,
  clock,
  input: { producerId, flyer, layoutImage, termsVersion, ...fields },
}: {
  supabase: SupabaseClient;
  admin: SupabaseClient;
  imageStore: ImageStore;
  clock: Clock;
  input: SubmissionInput;
}): Promise<{ id: number; isPublished: boolean }> {
  const { producer, email } = await requireSender({ supabase, producerId, termsVersion });
  const parsed = submissionSchema.safeParse(fields);
  if (!parsed.success) {
    throw new InvalidSubmission("Confira os campos: falta algum obrigatório, ou algum texto está longo demais.");
  }
  const event = parsed.data;
  const { data: city, error } = await admin.from("city").select("time_zone").eq("slug", producer.city).single();
  if (error) throw error;
  await checkFormatAndCategories(admin, event);
  if (isDraftOver(event, wallTimeInZone(clock.now(), city.time_zone))) {
    throw new InvalidSubmission("Informe ao menos uma Sessão que ainda vai acontecer.");
  }

  const venue = venueText(event.venue);
  const id = await withSubmissionImages(
    { imageStore, flyer, layoutImage, publish: producer.verified },
    async ({ flyerPath, layoutPath, flyerUrl, layoutUrl }) => {
      // The database checks again whether they are verified.
      const payload = producer.verified
        ? await buildEventPayload(admin, {
            ...event,
            city: producer.city,
            venue: { type: "text", text: venue },
            sessions: event.sessions.map(({ start, end }) => ({ start, end: end ?? undefined })),
            producers: [{ type: "saved", id: producer.id }],
            imageUrl: flyerUrl,
            layoutImageUrl: layoutUrl,
          })
        : null;
      const { data, error } = await admin.rpc("submit_event", {
        account: email,
        target_producer: producer.id,
        terms: termsVersion,
        input: {
          title: event.title,
          description: event.description,
          format: event.format,
          categories: event.categories,
          venue_text: venue,
          sessions: event.sessions,
          age_rating: event.ageRating,
          kids_area: event.kidsArea,
          accessibility: event.accessibility,
          socials: event.socials,
          is_free: event.isFree,
          price_min: event.isFree ? null : event.priceMin,
          price_max: event.isFree ? null : event.priceMax,
          cover_charge: event.coverCharge,
          ticket_url: event.ticketUrl,
          lineup: event.lineup,
          parking: event.parking,
          contact: event.contact,
          images: flyerPath ? [flyerPath] : [],
          layout_image: layoutPath,
        },
        event: payload,
      });
      if (error) {
        throw error.code === RLS_DENIED
          ? new PermissionDenied("Seu acesso a esta página mudou. Recarregue a página e envie de novo.")
          : error;
      }
      return data as number;
    },
  );
  return { id, isPublished: producer.verified };
}

export type Submission = {
  id: number;
  title: string;
  /** A request to change an Event, not a new one. */
  isChange: boolean;
  submittedAt: Date;
  timeZone: string;
  producer: { id: number; name: string; city: string };
} & (
  | { status: "in-review" }
  /** The Event may have been taken down after the approval. */
  | { status: "approved"; eventId: number | null; isPublished: boolean }
  | { status: "rejected"; reason: string }
);

/** The latest ones of the Producers the signed-in person takes care of. */
export async function listSubmissions({
  supabase,
  admin,
}: {
  supabase: SupabaseClient;
  /** Accounts do not see Events: it only tells which of theirs are published. */
  admin: SupabaseClient;
}): Promise<Submission[]> {
  const own = new Map((await listOwnProducers({ supabase })).map((producer) => [producer.id, producer]));
  if (own.size === 0) return [];
  const { data, error } = await supabase
    .from("submission")
    .select("id, title, submitted_at, producer_id, status, event_id, target_event_id, rejection_reason, producer(city(time_zone))")
    .in("producer_id", [...own.keys()])
    .order("submitted_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(50)
    .overrideTypes<
      {
        id: number;
        title: string;
        submitted_at: string;
        producer_id: number;
        status: "in_review" | "approved" | "rejected";
        event_id: number | null;
        target_event_id: number | null;
        rejection_reason: string | null;
        producer: { city: { time_zone: string } };
      }[],
      { merge: false }
    >();
  if (error) throw error;
  const eventIds = data.flatMap(({ event_id }) => (event_id ? [event_id] : []));
  const { data: published, error: eventsError } = await admin
    .from("event")
    .select("id")
    .in("id", eventIds)
    .is("unpublished_at", null);
  if (eventsError) throw eventsError;
  const publishedIds = new Set(published.map(({ id }) => id));

  return data.map((row) => {
    const { id, name, city } = own.get(row.producer_id)!;
    const submission = {
      id: row.id,
      title: row.title,
      isChange: row.target_event_id !== null,
      submittedAt: new Date(row.submitted_at),
      timeZone: row.producer.city.time_zone,
      producer: { id, name, city },
    };
    if (row.status === "rejected") return { ...submission, status: "rejected", reason: row.rejection_reason ?? "" };
    if (row.status === "in_review") return { ...submission, status: "in-review" };
    return { ...submission, status: "approved", eventId: row.event_id, isPublished: publishedIds.has(row.event_id ?? 0) };
  });
}
