import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Clock } from "@/lib/clock";
import { normalizeLineup } from "@/lib/lineup";
import type { ImageStore, Image } from "./images";

export const ageRatings = ["L", "10", "12", "14", "16", "18"] as const;
export const accessibilityFeatures = ["Libras", "Audiodescrição", "Legendas", "Sessão relaxada"] as const;
export const parkingOptions = ["Gratuito no local", "Pago no local", "Conveniado", "Na rua", "Sem estacionamento"] as const;
export const venueAccessibilityFeatures = [
  "Acesso sem degraus",
  "Elevador",
  "Banheiro acessível",
  "Vagas PCD",
  "Piso tátil",
  "Assentos reservados",
] as const;

export const wallTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(`${value}:00Z`)) && new Date(`${value}:00Z`).toISOString().startsWith(value), {
    error: "valid YYYY-MM-DDTHH:MM in the City's local time",
  });

const sessionSchema = z.object({ start: wallTime, end: wallTime.nullable() });
const lineupItemSchema = z.object({ time: z.string().nullable(), name: z.string() });

/** Output asked of the extractor. null means "not informed" in the post. */
export const extractionSchema = z.object({
  drafts: z.array(
    z.object({
      /** Number of the image that shows the event, from 1. */
      image: z.number().int().nullable(),
      title: z.string(),
      description: z.string(),
      format: z.string().nullable(),
      categories: z.array(z.string()),
      venue: z.string().nullable(),
      sessions: z.array(sessionSchema),
      ageRating: z.enum(ageRatings).nullable(),
      kidsArea: z.boolean().nullable(),
      isFree: z.boolean().nullable(),
      priceMin: z.number().min(0).nullable(),
      priceMax: z.number().min(0).nullable(),
      coverCharge: z.number().min(0).nullable(),
      ticketUrl: z.string().nullable(),
      lineup: z.array(lineupItemSchema).nullable(),
      parking: z.array(z.enum(parkingOptions)).nullable(),
      contact: z.string().nullable(),
      accessibility: z.array(z.enum(accessibilityFeatures)).nullable(),
      socials: z.array(z.string()).nullable(),
    }),
  ),
});

type ExtractedDraft = z.infer<typeof extractionSchema>["drafts"][number];

/** Keeps the valid items and leaves the others out. */
const validItems = <T>(item: z.ZodType<T>) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list.flatMap((value) => {
        const parsed = item.safeParse(value);
        return parsed.success ? [parsed.data] : [];
      }),
    );
const validItemsOrNull = <T>(item: z.ZodType<T>) =>
  validItems(item).transform((list) => (list.length > 0 ? list : null));

/** "24:00", which language models like, is 0:00 of the next day. */
const lenientWallTime = z.preprocess((value) => {
  const midnight = typeof value === "string" && /^(\d{4}-\d{2}-\d{2})T24:00$/.exec(value);
  const day = midnight ? Date.parse(`${midnight[1]}T00:00Z`) : NaN;
  return Number.isNaN(day) ? value : new Date(day + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
}, wallTime);

/**
 * What is accepted: the Curator reviews every Draft, so an invalid field becomes "not informed" instead of losing the
 * event. Only the title is indispensable.
 */
const lenientDraftSchema = z.object({
  image: z.number().int().nullable().catch(null),
  title: z.string().trim().min(1),
  description: z.string().catch(""),
  format: z.string().nullable().catch(null),
  categories: validItems(z.string()),
  venue: z.string().nullable().catch(null),
  sessions: validItems(z.object({ start: lenientWallTime, end: lenientWallTime.nullable().catch(null) })),
  ageRating: z.enum(ageRatings).nullable().catch(null),
  kidsArea: z.boolean().nullable().catch(null),
  isFree: z.boolean().nullable().catch(null),
  priceMin: z.number().min(0).nullable().catch(null),
  priceMax: z.number().min(0).nullable().catch(null),
  coverCharge: z.number().min(0).nullable().catch(null),
  ticketUrl: z.string().nullable().catch(null),
  lineup: validItemsOrNull(z.object({ time: z.string().nullable().catch(null), name: z.string() })),
  parking: validItemsOrNull(z.enum(parkingOptions)),
  contact: z.string().nullable().catch(null),
  accessibility: validItemsOrNull(z.enum(accessibilityFeatures)),
  socials: validItemsOrNull(z.string()),
}) satisfies z.ZodType<ExtractedDraft>;

function readDrafts(output: unknown): ExtractedDraft[] {
  const envelope = z.object({ drafts: z.array(z.unknown()) }).safeParse(output);
  if (!envelope.success) throw new InvalidExtraction(z.prettifyError(envelope.error));
  const { drafts } = envelope.data;
  const valid = drafts.flatMap((draft) => {
    const parsed = lenientDraftSchema.safeParse(draft);
    return parsed.success ? [parsed.data] : [];
  });
  // Not the same as a post without events, which is discarded.
  if (drafts.length > 0 && valid.length === 0) throw new InvalidExtraction("no draft has a title");
  if (valid.length < drafts.length) console.warn(`${drafts.length - valid.length} extracted drafts without a title were left out`);
  return valid;
}

export type ExtractionInput = {
  /** In carousel order. */
  images: Image[];
  caption: string;
  today: string;
  timeZone: string;
  formats: string[];
  categories: string[];
};

export interface DraftExtractor {
  extract(input: ExtractionInput): Promise<unknown>;
}

export type ExtractionFailure =
  | "no-credit"
  | "rate-limited"
  | "unavailable"
  | "misconfigured"
  /** The answer was cut off. */
  | "too-long"
  | "invalid";

export class ExtractionFailed extends Error {
  constructor(
    readonly reason: ExtractionFailure,
    message: string,
  ) {
    super(message);
  }
}

export class InvalidExtraction extends ExtractionFailed {
  constructor(reason: string) {
    super("invalid", `The extraction did not match the expected format: ${reason}`);
  }
}

/** When it fails, the Post stays pending, with the reason, and can be extracted again. */
export async function extractDrafts({
  supabase,
  imageStore,
  extractor,
  clock,
  postId,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  extractor: DraftExtractor;
  clock: Clock;
  postId: number;
}): Promise<{ drafts: number }> {
  const { data: post, error } = await supabase
    .from("collected_post")
    .select("id, city_id, caption, images, status, city(time_zone)")
    .eq("id", postId)
    .single()
    .overrideTypes<PostRow, { merge: false }>();
  if (error) throw error;
  if (post.status !== "pending" || post.images.length === 0) throw new Error(`Post ${postId} was already extracted.`);

  const [formats, categories] = await Promise.all([names(supabase, "format"), names(supabase, "category")]);
  const timeZone = post.city.time_zone;
  const input = {
    images: await Promise.all(post.images.map((path) => imageStore.readPostImage(path))),
    caption: post.caption ?? "",
    today: clock.now().toLocaleDateString("sv-SE", { timeZone }),
    timeZone,
    formats,
    categories,
  };
  let drafts: ExtractedDraft[];
  try {
    drafts = readDrafts(await extractor.extract(input));
  } catch (error) {
    const failure =
      error instanceof ExtractionFailed ? error : new ExtractionFailed("unavailable", `The extractor failed: ${error}`);
    const { error: recordError } = await supabase
      .from("collected_post")
      .update({ extraction_failure: failure.reason })
      .eq("id", post.id)
      .eq("status", "pending");
    if (recordError) console.error(`The failure of Post ${post.id} was not recorded`, recordError);
    throw failure;
  }

  // Only one of the concurrent extractions of the same Post manages to take it out of pending.
  const claim = async (change: Record<string, unknown>) => {
    const { data, error: statusError } = await supabase
      .from("collected_post")
      .update({ ...change, extraction_failure: null })
      .eq("id", post.id)
      .eq("status", "pending")
      .select("id");
    if (statusError) throw statusError;
    if (data.length === 0) throw new Error(`Post ${postId} was already extracted.`);
  };

  if (drafts.length === 0) {
    await claim({ status: "discarded", link: null, caption: null, images: [] });
    await imageStore.deletePostImages(post.images);
    return { drafts: 0 };
  }

  const { data: saved, error: draftsError } = await supabase.from("draft").insert(
    drafts.map((draft) => ({
      post_id: post.id,
      city_id: post.city_id,
      image_index: draft.image && draft.image >= 1 && draft.image <= post.images.length ? draft.image - 1 : 0,
      title: draft.title,
      description: draft.description,
      format: draft.format && formats.includes(draft.format) ? draft.format : null,
      categories: draft.categories.filter((category) => categories.includes(category)),
      venue_text: draft.venue,
      sessions: draft.sessions,
      age_rating: draft.ageRating,
      kids_area: draft.kidsArea,
      ...prices(draft),
      cover_charge: draft.coverCharge,
      ticket_url: draft.ticketUrl && /^https?:\/\//i.test(draft.ticketUrl) ? draft.ticketUrl : null,
      lineup: normalizeLineup(draft.lineup),
      parking: draft.parking?.length ? draft.parking : null,
      contact: draft.contact,
      accessibility: draft.accessibility,
      socials: draft.socials,
    })),
  ).select("id");
  if (draftsError) throw draftsError;
  try {
    await claim({ status: "processed" });
  } catch (error) {
    await supabase.from("draft").delete().in("id", saved.map((saved) => saved.id));
    throw error;
  }
  return { drafts: drafts.length };
}

/** Settles contradictions: a price means a paid ticket, and a free one has no price. */
function prices({ isFree, priceMin, priceMax }: z.infer<typeof extractionSchema>["drafts"][number]) {
  const values = isFree ? [] : [priceMin, priceMax].filter((price) => price !== null && price > 0).sort((a, b) => a! - b!);
  const [min = null, max = null] = values;
  return { is_free: min === null ? isFree : false, price_min: min, price_max: max === min ? null : max };
}

type PostRow = {
  id: number;
  city_id: number;
  caption: string | null;
  images: string[];
  status: "pending" | "processed" | "discarded";
  city: { time_zone: string };
};

async function names(supabase: SupabaseClient, table: "format" | "category"): Promise<string[]> {
  const { data, error } = await supabase.from(table).select("name").order("name");
  if (error) throw error;
  return data.map((row) => row.name);
}
