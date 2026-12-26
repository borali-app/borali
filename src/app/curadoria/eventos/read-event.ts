import type { EventInput, EventVenue } from "@/use-cases/create-event";
import { ageRatings, accessibilityFeatures } from "@/use-cases/extract-drafts";
import type { EventChanges } from "@/use-cases/review";

type Parsed<T> = { input: T } | { error: string };
type Reader = (form: FormData) => Parsed<EventChanges>;

const text = (form: FormData, field: string) => String(form.get(field) ?? "").trim();

const oneOf = <T extends string>(value: string, allowed: readonly T[]): T | null =>
  allowed.find((item) => item === value) ?? null;

const yesOrNo = (value: string): boolean | null => (value === "yes" ? true : value === "no" ? false : null);

/** One reader per form field, in the order the errors show up. */
const readers = {
  title: (form) => {
    const title = text(form, "title");
    return title ? { input: { title } } : { error: "Informe o título." };
  },
  description: (form) => ({ input: { description: text(form, "description") } }),
  format: (form) => {
    const format = text(form, "format");
    return format ? { input: { format } } : { error: "Escolha o Formato." };
  },
  categories: (form) => {
    const categories = form.getAll("category").map(String);
    return categories.length > 0 ? { input: { categories } } : { error: "Escolha ao menos uma Categoria." };
  },
  venue: (form) => {
    const venue = JSON.parse(text(form, "venue") || "null") as EventVenue | null;
    if (!venue || (venue.type === "text" && !venue.text.trim())) return { error: "Informe o Local." };
    return { input: { venue } };
  },
  sessions: (form) => {
    const ends = form.getAll("end").map(String);
    const sessions = form
      .getAll("start")
      .map((start, index) => ({ start: String(start), end: ends[index] || undefined }))
      .filter((session) => session.start);
    if (sessions.length === 0) return { error: "Informe ao menos uma Sessão." };
    if (sessions.some((session) => session.end && session.end <= session.start)) {
      return { error: "O fim de cada Sessão precisa ser depois do início." };
    }
    return { input: { sessions } };
  },
  ageRating: (form) => ({
    input: { ageRating: oneOf(text(form, "ageRating"), ageRatings) },
  }),
  isFree: (form) => ({ input: { isFree: yesOrNo(text(form, "is-free")) } }),
  kidsArea: (form) => ({ input: { kidsArea: yesOrNo(text(form, "kids-area")) } }),
  accessibility: (form) => {
    const accessibility = form
      .getAll("accessibility")
      .map((feature) => oneOf(String(feature), accessibilityFeatures))
      .filter((feature) => feature !== null);
    return { input: { accessibility: accessibility.length > 0 ? accessibility : null } };
  },
  socials: (form) => {
    const socials = text(form, "socials")
      .split("\n")
      .map((social) => social.trim())
      .filter(Boolean);
    return { input: { socials: socials.length > 0 ? socials : null } };
  },
} satisfies Record<string, Reader>;

export type EventField = keyof typeof readers;

function readFields(form: FormData, fields: EventField[]): Parsed<EventChanges> {
  const input: EventChanges = {};
  for (const field of fields) {
    const parsed: Parsed<EventChanges> = readers[field](form);
    if ("error" in parsed) return parsed;
    Object.assign(input, parsed.input);
  }
  return { input };
}

const allFields = Object.keys(readers) as EventField[];

/** Reads and validates the Event form (manual creation and Draft Review). */
export function readEvent(form: FormData): Parsed<EventInput> {
  const parsed = readFields(form, allFields);
  if ("error" in parsed) return parsed;
  return {
    input: {
      ...(parsed.input as Omit<EventInput, "city" | "imageUrl">),
      city: text(form, "city"),
      imageUrl: text(form, "image") || null,
    },
  };
}

/** Reads and validates only the fields the Curator checked to change in the published Event. */
export function readChanges(form: FormData): Parsed<EventChanges> {
  const checkedFields = form.getAll("apply").map(String);
  if (checkedFields.length === 0) return { error: "Marque ao menos uma mudança para aplicar." };
  const parsed = readFields(form, allFields.filter((field) => checkedFields.includes(field)));
  if ("error" in parsed) return parsed;
  const changes = parsed.input;
  if (checkedFields.includes("status")) {
    const status = oneOf(text(form, "status"), ["confirmed", "postponed", "cancelled"]);
    if (!status) return { error: "Escolha o Status do Evento." };
    changes.status = status;
  }
  if (checkedFields.includes("flyer")) changes.flyer = true;
  return { input: changes };
}
