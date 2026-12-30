import type { EventInput, EventVenue } from "@/use-cases/create-event";
import { frequencies, SESSION_TOO_LONG, isTooLongToRepeat } from "@/use-cases/recurrence";
import { parseLineup } from "@/lib/lineup";
import { ageRatings, accessibilityFeatures, parkingOptions } from "@/use-cases/extract-drafts";
import type { EventProducer } from "@/use-cases/producers";
import type { EventEdit } from "@/use-cases/curated-events";
import type { EventChanges } from "@/use-cases/review";
import type { ChangeRequestInput } from "@/use-cases/event-change-requests";
import type { SubmissionInput } from "@/use-cases/submissions";

type Parsed<T> = { input: T } | { error: string };
type Reader = (form: FormData) => Parsed<EventChanges>;

const text = (form: FormData, field: string) => String(form.get(field) ?? "").trim();

const oneOf = <T extends string>(value: string, allowed: readonly T[]): T | null =>
  allowed.find((item) => item === value) ?? null;

const yesOrNo = (value: string): boolean | null => (value === "yes" ? true : value === "no" ? false : null);

const INVALID_IMAGE = "A imagem precisa ser JPG, PNG ou WebP.";

/** null without a file, which takes the current image away. */
function imageFile(form: FormData, field: string): File | "invalid" | null {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return null;
  return ["image/jpeg", "image/png", "image/webp"].includes(file.type) ? file : "invalid";
}

/** One item per line; null when empty. */
function toLines(typed: string): string[] | null {
  const lines = typed
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : null;
}

export const readLines = (form: FormData, field: string): string[] | null => toLines(text(form, field));

/** null when empty, NaN when it is not a valid amount. */
function money(form: FormData, field: string): number | null {
  const typed = text(form, field).replace(",", ".");
  if (!typed) return null;
  return /^\d{1,8}(\.\d{1,2})?$/.test(typed) ? Number(typed) : NaN;
}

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
    const frequency = oneOf(text(form, "repeat"), frequencies);
    if (!frequency) return { input: { sessions } };
    const [first] = sessions.toSorted((a, b) => a.start.localeCompare(b.start));
    if (isTooLongToRepeat(first)) return { error: SESSION_TOO_LONG };
    const until = text(form, "repeat-until") || null;
    if (until && until < first.start.slice(0, 10)) {
      return { error: "O fim da Recorrência precisa ser depois da primeira Sessão." };
    }
    return { input: { sessions, recurrence: { frequency, until } } };
  },
  ageRating: (form) => ({
    input: { ageRating: oneOf(text(form, "ageRating"), ageRatings) },
  }),
  price: (form) => {
    const isFree = yesOrNo(text(form, "is-free"));
    const priceMin = money(form, "price-min");
    const priceMax = money(form, "price-max");
    if (Number.isNaN(priceMin) || Number.isNaN(priceMax)) return { error: "Confira o valor do ingresso." };
    if (isFree && (priceMin || priceMax)) return { error: "Evento gratuito não tem valor de ingresso." };
    if (priceMin === null && priceMax !== null) return { error: "Informe também o valor mínimo do ingresso." };
    if (priceMin !== null && priceMax !== null && priceMax < priceMin) {
      return { error: "O valor máximo do ingresso precisa ser maior que o mínimo." };
    }
    if (isFree) return { input: { isFree, priceMin: null, priceMax: null } };
    return { input: { isFree: priceMin === null ? isFree : false, priceMin, priceMax } };
  },
  coverCharge: (form) => {
    const coverCharge = money(form, "cover-charge");
    return Number.isNaN(coverCharge) ? { error: "Confira o valor do couvert." } : { input: { coverCharge } };
  },
  ticketUrl: (form) => {
    const ticketUrl = text(form, "ticket-url") || null;
    if (ticketUrl && !(/^https?:\/\//i.test(ticketUrl) && URL.canParse(ticketUrl))) {
      return { error: "O link de ingresso precisa começar com http:// ou https://." };
    }
    return { input: { ticketUrl } };
  },
  lineup: (form) => ({ input: { lineup: parseLineup(text(form, "lineup")) } }),
  layout: (form) => {
    const image = imageFile(form, "layout");
    return image === "invalid" ? { error: INVALID_IMAGE } : { input: { layoutImage: image } };
  },
  kidsArea: (form) => ({ input: { kidsArea: yesOrNo(text(form, "kids-area")) } }),
  parking: (form) => {
    const parking = form
      .getAll("parking")
      .map((option) => oneOf(String(option), parkingOptions))
      .filter((option) => option !== null);
    return { input: { parking: parking.length > 0 ? parking : null } };
  },
  contact: (form) => ({ input: { contact: text(form, "contact") || null } }),
  accessibility: (form) => {
    const accessibility = form
      .getAll("accessibility")
      .map((feature) => oneOf(String(feature), accessibilityFeatures))
      .filter((feature) => feature !== null);
    return { input: { accessibility: accessibility.length > 0 ? accessibility : null } };
  },
  socials: (form) => {
    return { input: { socials: readLines(form, "socials") } };
  },
  producers: (form) => {
    // The fields of the new ones come in the same order as their rows.
    const [names, companies, socials] = ["producer-name", "producer-company", "producer-socials"].map((field) =>
      form.getAll(field).map(String),
    );
    const producers = form
      .getAll("producer")
      .map(String)
      .filter(Boolean)
      .map((choice): EventProducer =>
        choice === "new"
          ? {
              type: "new",
              name: names.shift()?.trim() ?? "",
              company: companies.shift()?.trim() || null,
              socials: toLines(socials.shift() ?? ""),
            }
          : { type: "saved", id: Number(choice) },
      );
    if (producers.some((producer) => producer.type === "new" && !producer.name)) {
      return { error: "Informe o nome do Produtor cultural." };
    }
    if (producers.some((producer) => producer.type === "saved" && !Number.isSafeInteger(producer.id))) {
      return { error: "Escolha o Produtor cultural na lista." };
    }
    return { input: { producers } };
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

type SubmissionFields = Omit<SubmissionInput, "producerId">;

/** Reads the form of a Producer, where what helps the public to decide is not optional. */
export function readSubmission(form: FormData): Parsed<SubmissionFields> {
  const fields = allFields.filter((field) => field !== "venue" && field !== "producers");
  const parsed = readFields(form, fields);
  if ("error" in parsed) return parsed;
  const event = parsed.input;
  const venue = { name: text(form, "venue-name"), address: text(form, "venue-address") };
  if (!event.description) return { error: "Escreva a descrição." };
  if (!venue.name || !venue.address) return { error: "Informe o nome e o endereço do Local." };
  if (event.isFree == null) return { error: "Informe se o Evento é gratuito." };
  if (!event.ageRating) return { error: "Escolha a classificação indicativa." };
  if (event.kidsArea == null) return { error: "Informe se há espaço kids." };
  if (!event.accessibility && !text(form, "accessibility-none")) {
    return { error: "Marque os recursos de acessibilidade do Evento, ou “Nenhum destes recursos”." };
  }
  if (!event.socials) return { error: "Informe ao menos uma rede do Evento ou da produtora." };
  const flyer = imageFile(form, "flyer-file");
  if (flyer === "invalid") return { error: INVALID_IMAGE };
  if (!text(form, "terms")) return { error: "Aceite os termos de uso para enviar." };
  return {
    input: {
      title: event.title!,
      description: event.description,
      format: event.format!,
      categories: event.categories!,
      venue,
      sessions: event.sessions!.map(({ start, end }) => ({ start, end: end ?? null })),
      ageRating: event.ageRating,
      kidsArea: event.kidsArea,
      isFree: event.isFree,
      priceMin: event.priceMin ?? null,
      priceMax: event.priceMax ?? null,
      coverCharge: event.coverCharge ?? null,
      ticketUrl: event.ticketUrl ?? null,
      lineup: event.lineup ?? null,
      parking: event.parking ?? null,
      accessibility: event.accessibility ?? [],
      contact: event.contact ?? null,
      socials: event.socials,
      flyer,
      layoutImage: event.layoutImage ?? null,
      termsVersion: text(form, "terms"),
    },
  };
}

/** Reads only the fields a Producer checked to change in their Event. */
export function readChangeRequest(form: FormData): Parsed<Omit<ChangeRequestInput, "producerId" | "eventId">> {
  const checked = form.getAll("apply").map(String);
  if (checked.length === 0) return { error: "Marque ao menos uma mudança." };
  const parsed = readFields(
    form,
    allFields.filter((field) => field !== "venue" && field !== "producers" && checked.includes(field)),
  );
  if ("error" in parsed) return parsed;
  const { sessions, title, description, format, categories, ageRating, kidsArea, isFree, priceMin, priceMax } = parsed.input;
  const { coverCharge, ticketUrl, lineup, parking, accessibility, contact, socials, layoutImage } = parsed.input;
  const input: Omit<ChangeRequestInput, "producerId" | "eventId"> = {
    ...{ title, description, format, categories, ageRating, kidsArea, isFree, priceMin, priceMax },
    ...{ coverCharge, ticketUrl, lineup, parking, accessibility, contact, socials, layoutImage },
    sessions: sessions?.map(({ start, end }) => ({ start, end: end ?? null })),
    termsVersion: text(form, "terms"),
  };
  if (description === "") return { error: "Escreva a descrição." };
  if (checked.includes("venue")) {
    const venue = { name: text(form, "venue-name"), address: text(form, "venue-address") };
    if (!venue.name || !venue.address) return { error: "Informe o nome e o endereço do Local." };
    input.venue = venue;
  }
  if (checked.includes("status")) {
    const status = oneOf(text(form, "status"), ["confirmed", "postponed", "cancelled"]);
    if (!status) return { error: "Escolha o Status do Evento." };
    input.status = status;
  }
  if (checked.includes("image")) {
    const flyer = imageFile(form, "flyer-file");
    if (flyer === "invalid") return { error: INVALID_IMAGE };
    if (!flyer) return { error: "Anexe o flyer novo." };
    input.flyer = flyer;
  }
  if (!input.termsVersion) return { error: "Aceite os termos de uso para enviar." };
  return { input };
}

/** Reads and validates only the fields the Curator checked to change in the published Event. */
export function readChanges(form: FormData): Parsed<EventChanges & Pick<EventEdit, "image">> {
  const checkedFields = form.getAll("apply").map(String);
  if (checkedFields.length === 0) return { error: "Marque ao menos uma mudança para aplicar." };
  const parsed = readFields(form, allFields.filter((field) => checkedFields.includes(field)));
  if ("error" in parsed) return parsed;
  const changes: EventChanges & Pick<EventEdit, "image"> = parsed.input;
  if (checkedFields.includes("status")) {
    const status = oneOf(text(form, "status"), ["confirmed", "postponed", "cancelled"]);
    if (!status) return { error: "Escolha o Status do Evento." };
    changes.status = status;
  }
  if (checkedFields.includes("flyer")) changes.flyer = true;
  if (checkedFields.includes("image")) {
    const image = imageFile(form, "flyer-file");
    if (image === "invalid") return { error: INVALID_IMAGE };
    changes.image = image;
  }
  return { input: changes };
}
