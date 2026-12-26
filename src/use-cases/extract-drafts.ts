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

const wallTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(`${value}:00Z`)) && new Date(`${value}:00Z`).toISOString().startsWith(value), {
    error: "valid YYYY-MM-DDTHH:MM in the City's local time",
  });

/** Output expected from the extractor. null means "not informed" in the post. */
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
      sessions: z.array(z.object({ start: wallTime, end: wallTime.nullable() })),
      ageRating: z.enum(ageRatings).nullable(),
      kidsArea: z.boolean().nullable(),
      isFree: z.boolean().nullable(),
      priceMin: z.number().min(0).nullable(),
      priceMax: z.number().min(0).nullable(),
      coverCharge: z.number().min(0).nullable(),
      ticketUrl: z.string().nullable(),
      lineup: z.array(z.object({ time: z.string().nullable(), name: z.string() })).nullable(),
      parking: z.array(z.enum(parkingOptions)).nullable(),
      contact: z.string().nullable(),
      accessibility: z.array(z.enum(accessibilityFeatures)).nullable(),
      socials: z.array(z.string()).nullable(),
    }),
  ),
});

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

export class InvalidExtraction extends Error {
  constructor(reason: string) {
    super(`The extraction did not match the expected format: ${reason}`);
  }
}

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
  const output = await extractor.extract({
    images: await Promise.all(post.images.map((path) => imageStore.readPostImage(path))),
    caption: post.caption ?? "",
    today: clock.now().toLocaleDateString("sv-SE", { timeZone }),
    timeZone,
    formats,
    categories,
  });
  const extraction = extractionSchema.safeParse(output);
  if (!extraction.success) throw new InvalidExtraction(z.prettifyError(extraction.error));
  const { drafts } = extraction.data;

  // Only one of the concurrent extractions of the same Post manages to take it out of pending.
  const claim = async (change: Record<string, unknown>) => {
    const { data, error: statusError } = await supabase
      .from("collected_post")
      .update(change)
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
